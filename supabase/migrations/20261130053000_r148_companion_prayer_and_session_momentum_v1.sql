-- R148: Wire ILWIR Companion Prayer Companion (prayer_reminders_enabled) and
-- Session Momentum (checkin_reminders_enabled) server workers with strict
-- service_role-only ACL, idempotency, and safe lock_timeout.
SET lock_timeout = '3s';
SET statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.send_prayer_companion_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sent integer := 0;
  v_row record;
  v_local_now timestamp;
  v_local_day text;
  v_local_hour int;
BEGIN
  FOR v_row IN
    SELECT
      pp.user_id,
      COALESCE(NULLIF(pp.timezone, ''), 'Asia/Kuala_Lumpur') AS tz
    FROM public.profiles_private pp
    WHERE pp.prayer_reminders_enabled = true
      AND COALESCE(pp.reminders_paused, false) = false
  LOOP
    BEGIN
      v_local_now := timezone(v_row.tz, now());
    EXCEPTION WHEN OTHERS THEN
      v_local_now := timezone('Asia/Kuala_Lumpur', now());
    END;

    v_local_day := to_char(v_local_now, 'YYYY-MM-DD');
    v_local_hour := EXTRACT(HOUR FROM v_local_now)::int;

    -- Respectful calm windows (post-Fajr 06:xx, post-Dhuhr 13:xx, post-Asr 16:xx, post-Maghrib 19:xx)
    IF v_local_hour NOT IN (6, 13, 16, 19) THEN
      CONTINUE;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.notifications n
      WHERE n.user_id = v_row.user_id
        AND n.type = 'prayer_companion'
        AND n.data->>'local_day' = v_local_day
    ) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (
      v_row.user_id,
      'prayer_companion',
      'Barakah check-in',
      'Take a calm breath, renew your intention, and balance prayer with movement today.',
      jsonb_build_object(
        'kind', 'prayer_companion',
        'local_day', v_local_day,
        'tz', v_row.tz
      )
    );
    v_sent := v_sent + 1;
  END LOOP;

  RETURN v_sent;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_session_momentum_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sent integer := 0;
  v_row record;
BEGIN
  FOR v_row IN
    SELECT
      sp.user_id,
      s.id AS session_id,
      COALESCE(NULLIF(s.title, ''), 'Your upcoming match') AS session_title
    FROM public.session_participants sp
    JOIN public.sessions s ON s.id = sp.session_id
    JOIN public.profiles_private pp ON pp.user_id = sp.user_id
    WHERE sp.status IN ('joined', 'confirmed')
      AND s.status IN ('open', 'full', 'confirmed')
      AND s.starts_at BETWEEN (now() + interval '45 minutes') AND (now() + interval '95 minutes')
      AND pp.checkin_reminders_enabled = true
      AND COALESCE(pp.reminders_paused, false) = false
  LOOP
    IF EXISTS (
      SELECT 1
      FROM public.notifications n
      WHERE n.user_id = v_row.user_id
        AND n.type = 'session_momentum'
        AND n.data->>'session_id' = v_row.session_id::text
    ) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (
      v_row.user_id,
      'session_momentum',
      'Match in ~1 hour',
      v_row.session_title || ' starts soon — pack your kit and keep your QR check-in ready.',
      jsonb_build_object(
        'kind', 'session_momentum',
        'session_id', v_row.session_id::text,
        'url', '/sessions/' || v_row.session_id::text
      )
    );
    v_sent := v_sent + 1;
  END LOOP;

  RETURN v_sent;
END;
$$;

REVOKE ALL ON FUNCTION public.send_prayer_companion_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_prayer_companion_reminders() TO service_role;

REVOKE ALL ON FUNCTION public.send_session_momentum_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_session_momentum_reminders() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ilwir_prayer_companion_reminders') THEN
      PERFORM cron.schedule(
        'ilwir_prayer_companion_reminders',
        '15 * * * *',
        'SELECT public.send_prayer_companion_reminders();'
      );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ilwir_session_momentum_reminders') THEN
      PERFORM cron.schedule(
        'ilwir_session_momentum_reminders',
        '*/15 * * * *',
        'SELECT public.send_session_momentum_reminders();'
      );
    END IF;
  END IF;
END;
$$;
