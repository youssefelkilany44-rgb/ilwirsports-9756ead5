-- Quiet-hours timezone fallback: default to Asia/Kuala_Lumpur, not UTC.
--
-- enqueue_notification computes each recipient's local time to honour their
-- quiet hours (notif_quiet_start/end). It reads profiles_private.reminder_timezone,
-- but fell back to 'UTC' when a user never set one. ILWIR is a Malaysia-based
-- (now global) product: a KL user with no tz set had quiet hours evaluated in
-- UTC, i.e. shifted +8h — so 22:00–08:00 "night" silence landed at 06:00–16:00
-- their time, both pinging them overnight and muting them mid-afternoon.
--
-- Fix: the fallback is now 'Asia/Kuala_Lumpur' (UTC+8, no DST). Users outside
-- MY should still set reminder_timezone; the fallback simply matches the home
-- market instead of UTC. This is the ONLY change — the function body is an
-- exact reproduction of migration 20260812014500 otherwise.
--
-- OWNER-GATED: applying this migration to prod is a manual step.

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

  IF NOT public._notif_category_allowed(_user_id, _category) THEN
    INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
    VALUES (_user_id, _category, _priority, _dedup_key, 'pref_disabled', _metadata);
    RETURN jsonb_build_object('sent', false, 'reason', 'pref_disabled');
  END IF;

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

  SELECT pp.notif_quiet_start, pp.notif_quiet_end, pp.notif_ignored_streak,
         COALESCE(pp.reminder_timezone, 'Asia/Kuala_Lumpur')
    INTO _quiet_start, _quiet_end, _streak, _tz
    FROM public.profiles p
    LEFT JOIN public.profiles_private pp ON pp.id = p.id
   WHERE p.id = _user_id;

  IF _category NOT IN ('security','session_reminder') THEN
    IF COALESCE(_streak, 0) >= 5 AND _priority < 8 THEN
      INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
      VALUES (_user_id, _category, _priority, _dedup_key, 'engagement_decay', _metadata);
      RETURN jsonb_build_object('sent', false, 'reason', 'engagement_decay');
    END IF;

    IF _quiet_start IS NOT NULL AND _quiet_end IS NOT NULL THEN
      _local_time := (_now AT TIME ZONE COALESCE(_tz,'Asia/Kuala_Lumpur'))::time;
      IF (_quiet_start < _quiet_end AND _local_time >= _quiet_start AND _local_time < _quiet_end)
         OR (_quiet_start > _quiet_end AND (_local_time >= _quiet_start OR _local_time < _quiet_end)) THEN
        INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
        VALUES (_user_id, _category, _priority, _dedup_key, 'quiet_hours', _metadata);
        RETURN jsonb_build_object('sent', false, 'reason', 'quiet_hours');
      END IF;
    END IF;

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
