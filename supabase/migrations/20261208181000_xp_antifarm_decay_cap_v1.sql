-- XP anti-farm v1 (expert spec, owner directive 8 Dec 2026: caps/decay apply).
-- 1) Config table for tunable numbers.
-- 2) Repeat-roster decay on attendance XP: for the same player attending
--    sessions with the SAME HOST, awards decay 100/50/25/0% across a rolling
--    window (default 7 days).
-- 3) Daily cap: at most N XP-awarding attended sessions per account per day.
-- 4) Anomaly log rows whenever decay or the cap changes an award.
-- Join +20 stays flat (idempotent per session) but also respects the daily cap.
SET lock_timeout = '8s';
SET statement_timeout = '90s';

CREATE TABLE IF NOT EXISTS public.xp_antifarm_config (
  key text PRIMARY KEY,
  value integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.xp_antifarm_config (key, value) VALUES
  ('decay_window_days', 7),
  ('decay_2nd_pct', 50),
  ('decay_3rd_pct', 25),
  ('decay_4th_pct', 0),
  ('daily_attend_xp_cap', 2),
  ('min_session_minutes', 20)
ON CONFLICT (key) DO NOTHING;
REVOKE ALL ON public.xp_antifarm_config FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.attendance_anomaly_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  session_id uuid NOT NULL,
  kind text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.attendance_anomaly_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.attendance_anomaly_log TO service_role;

-- Attendance XP with decay + daily cap + anomaly logging.
CREATE OR REPLACE FUNCTION public.award_session_attendance_xp(
  _user_id uuid, _session_id uuid, _base_amount integer
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_host uuid;
  v_window int;
  v_prior int;
  v_pct int;
  v_amount int;
  v_cap int;
  v_today int;
BEGIN
  IF _user_id IS NULL OR _base_amount IS NULL OR _base_amount <= 0 THEN
    RETURN 0;
  END IF;

  SELECT s.host_id INTO v_host FROM public.sessions s WHERE s.id = _session_id;

  -- Daily cap: distinct sessions that already paid join/attend XP today (UTC).
  SELECT COALESCE((SELECT c.value FROM public.xp_antifarm_config c WHERE c.key = 'daily_attend_xp_cap'), 2)
    INTO v_cap;
  SELECT count(DISTINCT (x.ref_id)) INTO v_today
    FROM public.xp_events x
   WHERE x.user_id = _user_id
     AND x.reason::text IN ('session_joined', 'session_attended', 'review_attendance')
     AND x.ref_type = 'session'
     AND x.ref_id IS DISTINCT FROM _session_id
     AND x.created_at >= date_trunc('day', now());
  IF v_today >= v_cap THEN
    INSERT INTO public.attendance_anomaly_log (user_id, session_id, kind, metadata)
    VALUES (_user_id, _session_id, 'daily_cap_block',
            jsonb_build_object('cap', v_cap, 'sessions_today', v_today, 'base_amount', _base_amount));
    RETURN 0;
  END IF;

  -- Repeat-roster decay: prior attended sessions with the same host in window.
  SELECT COALESCE((SELECT c.value FROM public.xp_antifarm_config c WHERE c.key = 'decay_window_days'), 7)
    INTO v_window;
  SELECT count(*) INTO v_prior
    FROM public.session_participants sp
    JOIN public.sessions s ON s.id = sp.session_id
   WHERE sp.user_id = _user_id
     AND s.host_id = v_host
     AND sp.status::text = 'attended'
     AND sp.attended_at IS NOT NULL
     AND sp.session_id <> _session_id
     AND sp.attended_at >= now() - make_interval(days => v_window);
  v_pct := CASE
    WHEN v_prior <= 0 THEN 100
    WHEN v_prior = 1 THEN COALESCE((SELECT c.value FROM public.xp_antifarm_config c WHERE c.key = 'decay_2nd_pct'), 50)
    WHEN v_prior = 2 THEN COALESCE((SELECT c.value FROM public.xp_antifarm_config c WHERE c.key = 'decay_3rd_pct'), 25)
    ELSE COALESCE((SELECT c.value FROM public.xp_antifarm_config c WHERE c.key = 'decay_4th_pct'), 0)
  END;
  v_amount := round(_base_amount * v_pct / 100.0)::integer;

  IF v_pct < 100 THEN
    INSERT INTO public.attendance_anomaly_log (user_id, session_id, kind, metadata)
    VALUES (_user_id, _session_id, 'repeat_roster_decay',
            jsonb_build_object('prior_sessions_same_host', v_prior, 'pct', v_pct,
                               'window_days', v_window, 'base_amount', _base_amount));
  END IF;

  IF v_amount > 0 THEN
    PERFORM public.award_xp(_user_id, v_amount, 'session_attended', 'session', _session_id,
      jsonb_build_object('verified', true, 'provenance', 'qr_backed', 'decay_pct', v_pct));
  END IF;
  RETURN v_amount;
END;
$$;
REVOKE ALL ON FUNCTION public.award_session_attendance_xp(uuid, uuid, integer)
  FROM PUBLIC, anon, authenticated;

-- Rewire the participant trigger: join +20 respects the daily cap; attend +40
-- goes through decay/cap. Auto-host-child join skip preserved (r191).
CREATE OR REPLACE FUNCTION public.xp_on_participant_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public'
AS $function$
DECLARE
  v_auto_host_child boolean := false;
  v_cap int;
  v_today int;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = NEW.session_id
        AND s.parent_session_id IS NOT NULL
        AND s.host_id = NEW.user_id
    ) INTO v_auto_host_child;

    SELECT COALESCE((SELECT c.value FROM public.xp_antifarm_config c WHERE c.key = 'daily_attend_xp_cap'), 2)
      INTO v_cap;
    SELECT count(DISTINCT (x.ref_id)) INTO v_today
      FROM public.xp_events x
     WHERE x.user_id = NEW.user_id
       AND x.reason::text IN ('session_joined', 'session_attended', 'review_attendance')
       AND x.ref_type = 'session'
       AND x.ref_id IS DISTINCT FROM NEW.session_id
       AND x.created_at >= date_trunc('day', now());

    IF (NEW.status = 'joined' OR NEW.status = 'attended')
       AND NOT v_auto_host_child AND v_today < v_cap THEN
      PERFORM public.award_xp(NEW.user_id, 20, 'session_joined', 'session', NEW.session_id);
    END IF;

    IF NEW.status = 'attended' AND NEW.attended_at IS NOT NULL THEN
      PERFORM public.award_session_attendance_xp(NEW.user_id, NEW.session_id, 40);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'attended'
       AND NEW.attended_at IS NOT NULL
       AND (OLD.attended_at IS NULL OR OLD.status <> 'attended') THEN
      PERFORM public.award_session_attendance_xp(NEW.user_id, NEW.session_id, 40);
    END IF;
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.xp_on_participant_change() FROM PUBLIC, anon, authenticated;
