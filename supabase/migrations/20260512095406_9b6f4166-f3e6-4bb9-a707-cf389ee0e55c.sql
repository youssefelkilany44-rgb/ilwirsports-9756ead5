-- New profile preferences
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS reminder_frequency text NOT NULL DEFAULT 'daily',
  ADD COLUMN IF NOT EXISTS expiry_alert_days int NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS last_reminder_week date;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_reminder_frequency_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_reminder_frequency_check
    CHECK (reminder_frequency IN ('daily','once'));

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_expiry_alert_days_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_expiry_alert_days_check
    CHECK (expiry_alert_days BETWEEN 1 AND 60);

-- Replace reminder cron logic to honor frequency
CREATE OR REPLACE FUNCTION public.send_weekly_plan_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE r record;
DECLARE local_date date;
DECLARE local_week date;
BEGIN
  FOR r IN
    SELECT p.id, p.reminder_time, p.reminder_timezone, p.reminder_frequency, p.last_reminder_week
    FROM public.profiles p
    WHERE p.onboarded = true
      AND COALESCE(p.reminders_enabled, true) = true
      AND to_char((now() AT TIME ZONE COALESCE(p.reminder_timezone, 'UTC'))::time, 'HH24:MI') BETWEEN
          to_char(COALESCE(p.reminder_time, '09:00'::time), 'HH24:MI')
          AND to_char(COALESCE(p.reminder_time, '09:00'::time) + interval '14 minutes', 'HH24:MI')
  LOOP
    local_date := (now() AT TIME ZONE COALESCE(r.reminder_timezone, 'UTC'))::date;
    local_week := date_trunc('week', local_date)::date;

    -- daily: skip if already sent today; once: skip if already sent this ISO week
    IF r.reminder_frequency = 'once' THEN
      IF r.last_reminder_week IS NOT NULL AND r.last_reminder_week >= local_week THEN
        CONTINUE;
      END IF;
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id = r.id
          AND n.type = 'plan_reminder'
          AND (n.created_at AT TIME ZONE COALESCE(r.reminder_timezone, 'UTC'))::date = local_date
      ) THEN
        CONTINUE;
      END IF;
    END IF;

    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      r.id, 'plan_reminder',
      'Your week of identity awaits',
      CASE WHEN r.reminder_frequency = 'once'
           THEN 'A weekly nudge — tick off your Sport and Deen actions.'
           ELSE 'Tick off today''s Sport and Deen actions to keep your streak alive.' END,
      '/profile'
    );

    UPDATE public.profiles SET last_reminder_week = local_week WHERE id = r.id;
  END LOOP;
END;
$$;