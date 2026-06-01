
-- 1. Profile reminder settings
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS reminder_time time NOT NULL DEFAULT '09:00',
  ADD COLUMN IF NOT EXISTS reminder_timezone text NOT NULL DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS reminders_enabled boolean NOT NULL DEFAULT true;

-- 2. Reward expiration (90 days from unlock by default)
ALTER TABLE public.reward_unlocks
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

UPDATE public.reward_unlocks
  SET expires_at = unlocked_at + interval '90 days'
  WHERE expires_at IS NULL;

-- Trigger: auto-set expires_at on insert
CREATE OR REPLACE FUNCTION public.reward_unlocks_set_expiry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.expires_at IS NULL THEN
    NEW.expires_at := NEW.unlocked_at + interval '90 days';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS reward_unlocks_set_expiry ON public.reward_unlocks;
CREATE TRIGGER reward_unlocks_set_expiry
  BEFORE INSERT ON public.reward_unlocks
  FOR EACH ROW EXECUTE FUNCTION public.reward_unlocks_set_expiry();

-- 3. Updated reminder function: honors per-user time + timezone
CREATE OR REPLACE FUNCTION public.send_weekly_plan_reminders()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, type, title, body, link)
  SELECT
    p.id,
    'plan_reminder',
    'Your week of identity awaits',
    'Tick off today''s Sport and Deen actions to keep your streak alive.',
    '/profile'
  FROM public.profiles p
  WHERE p.onboarded = true
    AND COALESCE(p.reminders_enabled, true) = true
    -- match user's local time within the 15-min cron window
    AND to_char((now() AT TIME ZONE COALESCE(p.reminder_timezone, 'UTC'))::time, 'HH24:MI') BETWEEN
        to_char(COALESCE(p.reminder_time, '09:00'::time), 'HH24:MI')
        AND to_char(COALESCE(p.reminder_time, '09:00'::time) + interval '14 minutes', 'HH24:MI')
    AND NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = p.id
        AND n.type = 'plan_reminder'
        AND n.created_at::date = (now() AT TIME ZONE COALESCE(p.reminder_timezone, 'UTC'))::date
    );
END;
$$;

-- 4. Reschedule cron to run every 15 minutes so per-user times can fire
DO $$
DECLARE _jobid bigint;
BEGIN
  SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'plan-reminders-daily';
  IF _jobid IS NOT NULL THEN PERFORM cron.unschedule(_jobid); END IF;
  SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'plan-reminders-quarterhour';
  IF _jobid IS NOT NULL THEN PERFORM cron.unschedule(_jobid); END IF;
END $$;

SELECT cron.schedule(
  'plan-reminders-quarterhour',
  '*/15 * * * *',
  $$ SELECT public.send_weekly_plan_reminders(); $$
);
