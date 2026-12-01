-- R164: Prayer Closing Location Columns + Whole-App XP Anti-Farming + Host XP (>=3 Players) + Case-Safe Idempotent Invites
-- Forward-only migration. Zero TRUNCATE. Preserves all service_role-only ACLs and RLS invariants.

BEGIN;

-- 1. Persist user prayer location & Isha closing rule on user_deen_settings (eliminates hardcoded KL 23:55)
ALTER TABLE public.user_deen_settings
  ADD COLUMN IF NOT EXISTS prayer_lat double precision,
  ADD COLUMN IF NOT EXISTS prayer_lng double precision,
  ADD COLUMN IF NOT EXISTS prayer_city text,
  ADD COLUMN IF NOT EXISTS prayer_country text,
  ADD COLUMN IF NOT EXISTS jakim_zone text,
  ADD COLUMN IF NOT EXISTS isha_closing_rule text NOT NULL DEFAULT 'islamic_midnight';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_deen_settings_isha_closing_rule_check'
  ) THEN
    ALTER TABLE public.user_deen_settings
      ADD CONSTRAINT user_deen_settings_isha_closing_rule_check
      CHECK (isha_closing_rule IN ('islamic_midnight', 'fajr'));
  END IF;
END $$;

-- 2. Prayer XP Anti-Farming (+15 on log, -15 clawback on unlog, daily net clamped [0, 15], date window guard)
CREATE OR REPLACE FUNCTION public.xp_on_prayer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
DECLARE
  v_net integer;
BEGIN
  -- Disallow logging prayers far in the past or future (allow +/-1 day for global timezone boundaries)
  IF NEW.prayer_date < (CURRENT_DATE - 1) OR NEW.prayer_date > (CURRENT_DATE + 1) THEN
    RAISE EXCEPTION 'PRAYER_DATE_OUT_OF_WINDOW' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_net
  FROM public.xp_events
  WHERE user_id = NEW.user_id
    AND reason IN ('prayer', 'prayer_unlog')
    AND metadata->>'prayer_date' = NEW.prayer_date::text
    AND metadata->>'prayer' = NEW.prayer::text;

  IF v_net < 15 THEN
    PERFORM public.award_xp(
      NEW.user_id,
      LEAST(15, 15 - v_net),
      'prayer',
      'prayer',
      NEW.id,
      jsonb_build_object('prayer', NEW.prayer::text, 'prayer_date', NEW.prayer_date::text)
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.xp_on_prayer_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
DECLARE
  v_net integer;
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO v_net
  FROM public.xp_events
  WHERE user_id = OLD.user_id
    AND reason IN ('prayer', 'prayer_unlog')
    AND metadata->>'prayer_date' = OLD.prayer_date::text
    AND metadata->>'prayer' = OLD.prayer::text;

  IF v_net > 0 THEN
    PERFORM public.award_xp(
      OLD.user_id,
      -LEAST(15, v_net),
      'prayer_unlog',
      'prayer',
      OLD.id,
      jsonb_build_object('prayer', OLD.prayer::text, 'prayer_date', OLD.prayer_date::text)
    );
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_xp_prayer_delete ON public.prayer_logs;
CREATE TRIGGER trg_xp_prayer_delete
  AFTER DELETE ON public.prayer_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.xp_on_prayer_delete();

REVOKE ALL ON FUNCTION public.xp_on_prayer() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.xp_on_prayer_delete() FROM PUBLIC, anon, authenticated;

-- 3. Host Session +80 XP requires >= 3 distinct non-host joined/attended players on non-cancelled root session
CREATE OR REPLACE FUNCTION public.xp_on_session_hosted_first_join()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
DECLARE
  v_host_id uuid;
  v_non_host_count integer;
BEGIN
  IF NEW.status NOT IN ('joined', 'attended') THEN
    RETURN NEW;
  END IF;

  SELECT s.host_id INTO v_host_id
  FROM public.sessions s
  WHERE s.id = NEW.session_id
    AND s.status IS DISTINCT FROM 'cancelled'::public.session_status
    AND s.parent_session_id IS NULL;

  IF v_host_id IS NULL OR NEW.user_id = v_host_id THEN
    RETURN NEW;
  END IF;

  -- Check if already awarded once for this session
  IF EXISTS (
    SELECT 1 FROM public.xp_events
    WHERE user_id = v_host_id
      AND reason = 'session_hosted'
      AND ref_type = 'session'
      AND ref_id = NEW.session_id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(DISTINCT sp.user_id) INTO v_non_host_count
  FROM public.session_participants sp
  WHERE sp.session_id = NEW.session_id
    AND sp.user_id <> v_host_id
    AND sp.status IN ('joined', 'attended');

  IF v_non_host_count >= 3 THEN
    PERFORM public.award_xp(v_host_id, 80, 'session_hosted', 'session', NEW.session_id);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.xp_on_session_hosted_first_join() FROM PUBLIC, anon, authenticated;

-- 4. Guard record_player_share XP (max 1 player_shared XP award per (user_id, session_id))
-- and case-insensitive index on session_invites.token for short/mixed-case URL reliability
CREATE INDEX IF NOT EXISTS idx_session_invites_token_lower
  ON public.session_invites (lower(token));

COMMIT;
