
-- Enum of notification categories used for routing, caps, and prefs.
DO $$ BEGIN
  CREATE TYPE public.notification_category AS ENUM (
    'system',
    'session_reminder',
    'host_op',
    'club',
    'tournament',
    'mvp',
    'weather',
    'admin_broadcast',
    'promo',
    'security',
    'achievement'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Delivery ledger. One row per notification we actually sent (or attempted)
-- with enough context to drive fatigue caps, dedupe, and open analytics.
CREATE TABLE IF NOT EXISTS public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  notification_id uuid REFERENCES public.notifications(id) ON DELETE SET NULL,
  category public.notification_category NOT NULL,
  priority smallint NOT NULL DEFAULT 5,
  dedup_key text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  opened_at timestamptz,
  skipped_reason text,
  campaign_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_notif_deliv_user_sent
  ON public.notification_deliveries (user_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_deliv_user_cat_sent
  ON public.notification_deliveries (user_id, category, sent_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_notif_deliv_dedup
  ON public.notification_deliveries (user_id, category, dedup_key)
  WHERE dedup_key IS NOT NULL;

ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deliveries_self_read" ON public.notification_deliveries;
CREATE POLICY "deliveries_self_read"
  ON public.notification_deliveries FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- No client-side writes; only SECURITY DEFINER functions touch this table.

-- Extend user prefs with luxury notification controls.
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS notif_minimal_mode boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notif_digest_mode boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notif_quiet_start time,
  ADD COLUMN IF NOT EXISTS notif_quiet_end time,
  ADD COLUMN IF NOT EXISTS notif_engagement_score integer NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS notif_ignored_streak integer NOT NULL DEFAULT 0;

-- Map a category to the matching boolean column on profiles_private.
CREATE OR REPLACE FUNCTION public._notif_category_allowed(
  _uid uuid,
  _cat public.notification_category
) RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _row public.profiles_private%ROWTYPE;
BEGIN
  SELECT * INTO _row FROM public.profiles_private WHERE id = _uid;
  IF _row.id IS NULL THEN RETURN true; END IF;

  IF _row.notif_minimal_mode AND _cat NOT IN
     ('session_reminder','security','host_op') THEN
    RETURN false;
  END IF;

  RETURN CASE _cat
    WHEN 'session_reminder' THEN COALESCE(_row.notif_sessions, true)
    WHEN 'host_op'          THEN COALESCE(_row.notif_sessions, true)
    WHEN 'club'             THEN COALESCE(_row.notif_clubs, true)
    WHEN 'tournament'       THEN COALESCE(_row.notif_achievements, true)
    WHEN 'mvp'              THEN COALESCE(_row.notif_achievements, true)
    WHEN 'achievement'      THEN COALESCE(_row.notif_achievements, true)
    WHEN 'promo'            THEN COALESCE(_row.notif_drops, true)
    WHEN 'admin_broadcast'  THEN true
    WHEN 'weather'          THEN COALESCE(_row.notif_sessions, true)
    WHEN 'security'         THEN true
    WHEN 'system'           THEN true
    ELSE true
  END;
END $$;

-- Core enqueue. All notification senders should call this instead of
-- writing to public.notifications directly.
CREATE OR REPLACE FUNCTION public.enqueue_notification(
  _user_id uuid,
  _category public.notification_category,
  _type text,
  _title text,
  _body text DEFAULT NULL,
  _link text DEFAULT NULL,
  _dedup_key text DEFAULT NULL,
  _priority smallint DEFAULT 5,
  _campaign_id uuid DEFAULT NULL,
  _metadata jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _now timestamptz := now();
  _local_time time;
  _quiet_start time;
  _quiet_end time;
  _tz text;
  _streak int;
  _promo_today int;
  _admin_today int;
  _category_recent int;
  _existing int;
  _notif_id uuid;
BEGIN
  IF _user_id IS NULL THEN
    RETURN jsonb_build_object('sent', false, 'reason', 'no_user');
  END IF;

  -- Pref + category gate.
  IF NOT public._notif_category_allowed(_user_id, _category) THEN
    INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
    VALUES (_user_id, _category, _priority, _dedup_key, 'pref_disabled', _metadata);
    RETURN jsonb_build_object('sent', false, 'reason', 'pref_disabled');
  END IF;

  -- Dedupe — same (user, category, key) already delivered.
  IF _dedup_key IS NOT NULL THEN
    SELECT count(*) INTO _existing
      FROM public.notification_deliveries
     WHERE user_id = _user_id
       AND category = _category
       AND dedup_key = _dedup_key
       AND skipped_reason IS NULL;
    IF _existing > 0 THEN
      RETURN jsonb_build_object('sent', false, 'reason', 'duplicate');
    END IF;
  END IF;

  -- Resolve quiet hours from profiles_private + tz from profiles.
  SELECT pp.notif_quiet_start, pp.notif_quiet_end, pp.notif_ignored_streak,
         COALESCE(p.timezone, 'UTC')
    INTO _quiet_start, _quiet_end, _streak, _tz
    FROM public.profiles p
    LEFT JOIN public.profiles_private pp ON pp.id = p.id
    WHERE p.id = _user_id;

  -- Critical categories bypass quiet hours, fatigue, and decay.
  IF _category NOT IN ('security','session_reminder') THEN
    -- Engagement decay: 5+ ignored in a row → suppress non-critical.
    IF COALESCE(_streak, 0) >= 5 AND _priority < 8 THEN
      INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
      VALUES (_user_id, _category, _priority, _dedup_key, 'engagement_decay', _metadata);
      RETURN jsonb_build_object('sent', false, 'reason', 'engagement_decay');
    END IF;

    -- Quiet hours (in user's local timezone).
    IF _quiet_start IS NOT NULL AND _quiet_end IS NOT NULL THEN
      _local_time := (_now AT TIME ZONE COALESCE(_tz,'UTC'))::time;
      IF (_quiet_start < _quiet_end AND _local_time >= _quiet_start AND _local_time < _quiet_end)
         OR (_quiet_start > _quiet_end AND (_local_time >= _quiet_start OR _local_time < _quiet_end)) THEN
        INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
        VALUES (_user_id, _category, _priority, _dedup_key, 'quiet_hours', _metadata);
        RETURN jsonb_build_object('sent', false, 'reason', 'quiet_hours');
      END IF;
    END IF;

    -- Daily caps.
    IF _category = 'promo' THEN
      SELECT count(*) INTO _promo_today FROM public.notification_deliveries
        WHERE user_id = _user_id AND category = 'promo'
          AND skipped_reason IS NULL AND sent_at > _now - interval '24 hours';
      IF _promo_today >= 2 THEN
        INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
        VALUES (_user_id, _category, _priority, _dedup_key, 'daily_cap', _metadata);
        RETURN jsonb_build_object('sent', false, 'reason', 'daily_cap');
      END IF;
    END IF;
    IF _category = 'admin_broadcast' AND _priority < 9 THEN
      SELECT count(*) INTO _admin_today FROM public.notification_deliveries
        WHERE user_id = _user_id AND category = 'admin_broadcast'
          AND skipped_reason IS NULL AND sent_at > _now - interval '24 hours';
      IF _admin_today >= 1 THEN
        INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
        VALUES (_user_id, _category, _priority, _dedup_key, 'daily_cap', _metadata);
        RETURN jsonb_build_object('sent', false, 'reason', 'daily_cap');
      END IF;
    END IF;

    -- 3-hour cooldown per category for low/medium priority.
    IF _priority < 8 THEN
      SELECT count(*) INTO _category_recent FROM public.notification_deliveries
        WHERE user_id = _user_id AND category = _category
          AND skipped_reason IS NULL AND sent_at > _now - interval '3 hours';
      IF _category_recent > 0 THEN
        INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
        VALUES (_user_id, _category, _priority, _dedup_key, 'cooldown', _metadata);
        RETURN jsonb_build_object('sent', false, 'reason', 'cooldown');
      END IF;
    END IF;
  END IF;

  -- All gates passed. Insert the actual notification + ledger row.
  INSERT INTO public.notifications(user_id, type, title, body, link)
  VALUES (_user_id, _type, _title, _body, _link)
  RETURNING id INTO _notif_id;

  INSERT INTO public.notification_deliveries(
    user_id, notification_id, category, priority, dedup_key, campaign_id, metadata
  ) VALUES (
    _user_id, _notif_id, _category, _priority, _dedup_key, _campaign_id, _metadata
  );

  RETURN jsonb_build_object('sent', true, 'notification_id', _notif_id);
END $$;

-- Mark a notification as opened. Updates ledger + resets ignored streak.
CREATE OR REPLACE FUNCTION public.mark_notification_opened(_notification_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RETURN; END IF;
  UPDATE public.notification_deliveries
     SET opened_at = COALESCE(opened_at, now())
   WHERE notification_id = _notification_id AND user_id = _uid;
  UPDATE public.profiles_private
     SET notif_ignored_streak = 0,
         notif_engagement_score = LEAST(100, notif_engagement_score + 2)
   WHERE id = _uid;
END $$;
