-- R164b: Forward-only patch following 20261202015000 (enum) and 20261202020000 (base).
-- 1. Maps 'prayer_unlog' -> 'barakah'::xp_category in xp_event_set_category().
-- 2. Supports both historical metadata->>'date' and new metadata->>'prayer_date' in prayer XP triggers.
-- 3. Prevents log->unlog->log cycles from re-minting reward_points_ledger (+1 pt) or boost_bonus rows
--    by enforcing at most one positive 'prayer' XP grant per (user_id, prayer_date, prayer).

BEGIN;

CREATE OR REPLACE FUNCTION public.xp_event_set_category()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.category IS NOT NULL THEN RETURN NEW; END IF;
  NEW.category := CASE NEW.reason::text
    WHEN 'prayer' THEN 'barakah'::xp_category
    WHEN 'prayer_unlog' THEN 'barakah'::xp_category
    WHEN 'prayer_streak_milestone' THEN 'barakah'::xp_category
    WHEN 'dhikr_session' THEN 'barakah'::xp_category
    WHEN 'barakah_daily' THEN 'barakah'::xp_category
    WHEN 'session_joined' THEN 'brotherhood'::xp_category
    WHEN 'session_attended' THEN 'activity'::xp_category
    WHEN 'attendance_scan' THEN 'activity'::xp_category
    WHEN 'session_hosted' THEN 'leadership'::xp_category
    WHEN 'mvp' THEN 'leadership'::xp_category
    WHEN 'no_show_avoided' THEN 'consistency'::xp_category
    WHEN 'positive_rating' THEN 'brotherhood'::xp_category
    WHEN 'club_join' THEN 'brotherhood'::xp_category
    WHEN 'club_activity' THEN 'brotherhood'::xp_category
    WHEN 'friend_invite' THEN 'leadership'::xp_category
    WHEN 'punctuality' THEN 'consistency'::xp_category
    WHEN 'plan_complete' THEN 'consistency'::xp_category
    WHEN 'streak_bonus' THEN 'consistency'::xp_category
    WHEN 'goal_logged' THEN 'activity'::xp_category
    ELSE 'activity'::xp_category
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.xp_event_set_category() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.xp_on_prayer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
BEGIN
  IF NEW.prayer_date < (CURRENT_DATE - 1) OR NEW.prayer_date > (CURRENT_DATE + 1) THEN
    RAISE EXCEPTION 'PRAYER_DATE_OUT_OF_WINDOW' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.xp_events
    WHERE user_id = NEW.user_id
      AND reason = 'prayer'
      AND amount > 0
      AND COALESCE(metadata->>'prayer_date', metadata->>'date') = NEW.prayer_date::text
      AND metadata->>'prayer' = NEW.prayer::text
  ) THEN
    PERFORM public.award_xp(
      NEW.user_id,
      15,
      'prayer',
      'prayer',
      NEW.id,
      jsonb_build_object(
        'prayer', NEW.prayer::text,
        'date', NEW.prayer_date::text,
        'prayer_date', NEW.prayer_date::text
      )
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
    AND COALESCE(metadata->>'prayer_date', metadata->>'date') = OLD.prayer_date::text
    AND metadata->>'prayer' = OLD.prayer::text;

  IF v_net > 0 THEN
    PERFORM public.award_xp(
      OLD.user_id,
      -LEAST(15, v_net),
      'prayer_unlog',
      'prayer',
      OLD.id,
      jsonb_build_object(
        'prayer', OLD.prayer::text,
        'date', OLD.prayer_date::text,
        'prayer_date', OLD.prayer_date::text
      )
    );
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.xp_on_prayer() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.xp_on_prayer_delete() FROM PUBLIC, anon, authenticated;

COMMIT;
