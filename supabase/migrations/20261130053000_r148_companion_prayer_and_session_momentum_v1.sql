-- R148/R155: Wire Prayer Companion (`prayer_reminders_enabled`) & Session Momentum (`checkin_reminders_enabled`)
-- Schema-verified against live Postgres:
--   profiles_private: (id, reminder_timezone, reminders_enabled, prayer_reminders_enabled, checkin_reminders_enabled)
--   sessions: (id, title, start_at, status IN ('scheduled','live','completed','cancelled'))
--   session_participants: (session_id, user_id, status = 'joined')
--   notifications: (id, user_id, type, title, body, link, read_at, created_at)

SET lock_timeout = '3s';
SET statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.send_prayer_companion_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sent integer := 0;
  v_row record;
  v_local_hour integer;
  v_today text;
BEGIN
  FOR v_row IN
    SELECT pp.id AS user_id,
           COALESCE(NULLIF(pp.reminder_timezone, ''), 'Asia/Kuala_Lumpur') AS tz
    FROM public.profiles_private pp
    WHERE pp.prayer_reminders_enabled = true
      AND COALESCE(pp.reminders_enabled, true) = true
    LIMIT 200
  LOOP
    BEGIN
      v_local_hour := EXTRACT(HOUR FROM (now() AT TIME ZONE v_row.tz))::integer;
      v_today := to_char(now() AT TIME ZONE v_row.tz, 'YYYY-MM-DD');
    EXCEPTION WHEN OTHERS THEN
      v_local_hour := EXTRACT(HOUR FROM (now() AT TIME ZONE 'Asia/Kuala_Lumpur'))::integer;
      v_today := to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYY-MM-DD');
    END;

    -- Respectful morning / post-Asr reflection windows
    IF v_local_hour IN (6, 17) THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id = v_row.user_id
          AND n.type = 'prayer_companion'
          AND n.created_at >= now() - interval '8 hours'
      ) THEN
        INSERT INTO public.notifications (user_id, type, title, body, link)
        VALUES (
          v_row.user_id,
          'prayer_companion',
          'Prayer Companion',
          'Take a quiet moment for prayer and remembrance before your next session.',
          '/deen'
        );
        v_sent := v_sent + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN v_sent;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_session_momentum_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sent integer := 0;
  v_row record;
BEGIN
  FOR v_row IN
    SELECT sp.user_id, s.id AS session_id, s.title, s.start_at
    FROM public.session_participants sp
    JOIN public.sessions s ON s.id = sp.session_id
    JOIN public.profiles_private pp ON pp.id = sp.user_id
    WHERE sp.status = 'joined'
      AND s.status = 'scheduled'
      AND s.start_at BETWEEN now() + interval '45 minutes' AND now() + interval '90 minutes'
      AND pp.checkin_reminders_enabled = true
      AND COALESCE(pp.reminders_enabled, true) = true
    LIMIT 200
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = v_row.user_id
        AND n.type = 'session_momentum'
        AND n.link = ('/sessions/' || v_row.session_id::text)
        AND n.created_at >= now() - interval '6 hours'
    ) THEN
      INSERT INTO public.notifications (user_id, type, title, body, link)
      VALUES (
        v_row.user_id,
        'session_momentum',
        'Match in ~1h — get ready',
        format('%s kicks off soon. Pack your kit and keep your QR check-in ready.', COALESCE(v_row.title, 'Your session')),
        '/sessions/' || v_row.session_id::text
      );
      v_sent := v_sent + 1;
    END IF;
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
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.schedule('ilwir_prayer_companion_reminders', '15 * * * *', 'SELECT public.send_prayer_companion_reminders();');
    PERFORM cron.schedule('ilwir_session_momentum_reminders', '*/15 * * * *', 'SELECT public.send_session_momentum_reminders();');
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
