-- 1. Audit table for reminder evaluations
CREATE TABLE IF NOT EXISTS public.reminder_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('sent','skipped')),
  reason text NOT NULL CHECK (reason IN (
    'delivered','prayer_window','inactive','week_complete','frequency_cap','duplicate_day'
  )),
  personality text,
  title text,
  body text,
  next_scheduled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminder_events_user_recent
  ON public.reminder_events (user_id, evaluated_at DESC);

ALTER TABLE public.reminder_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own reminder events" ON public.reminder_events;
CREATE POLICY "Users read own reminder events"
  ON public.reminder_events FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- No INSERT/UPDATE/DELETE policy — only SECURITY DEFINER cron writes.

-- 2. Rewrite reminder cron to log every iteration
CREATE OR REPLACE FUNCTION public.send_weekly_plan_reminders()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  local_date date;
  local_week date;
  local_hour int;
  in_prayer_window boolean;
  is_inactive boolean;
  completions_done int;
  completions_total int;
  notif_title text;
  notif_body text;
  personality text;
  next_at timestamptz;
BEGIN
  FOR r IN
    SELECT p.id,
           pp.reminder_time, pp.reminder_timezone, pp.reminder_frequency,
           pp.last_reminder_week, pp.reminder_personality,
           pp.last_activity_at, pp.inactivity_pause_days
      FROM public.profiles p
      JOIN public.profiles_private pp ON pp.id = p.id
     WHERE p.onboarded = true
       AND COALESCE(pp.reminders_enabled, true) = true
       AND to_char((now() AT TIME ZONE COALESCE(pp.reminder_timezone, 'UTC'))::time, 'HH24:MI')
           BETWEEN to_char(COALESCE(pp.reminder_time, '09:00'::time), 'HH24:MI')
               AND to_char(COALESCE(pp.reminder_time, '09:00'::time) + interval '14 minutes', 'HH24:MI')
  LOOP
    local_date := (now() AT TIME ZONE COALESCE(r.reminder_timezone, 'UTC'))::date;
    local_week := date_trunc('week', local_date)::date;
    local_hour := extract(hour FROM (now() AT TIME ZONE COALESCE(r.reminder_timezone, 'UTC')))::int;
    personality := COALESCE(r.reminder_personality, 'gentle');
    -- Next nominal scheduled time = tomorrow at reminder_time in user's tz.
    next_at := ((local_date + 1)::timestamp
                + COALESCE(r.reminder_time, '09:00'::time))
               AT TIME ZONE COALESCE(r.reminder_timezone, 'UTC');

    -- Prayer-window skip
    in_prayer_window := local_hour IN (5, 12, 15, 18, 19);
    IF in_prayer_window THEN
      INSERT INTO public.reminder_events
        (user_id, status, reason, personality, next_scheduled_at)
      VALUES (r.id, 'skipped', 'prayer_window', personality, next_at);
      CONTINUE;
    END IF;

    -- Weekly missions already complete
    SELECT count(*) INTO completions_done
      FROM public.plan_item_completions
     WHERE user_id = r.id AND week_start = local_week;
    SELECT count(*) INTO completions_total
      FROM public.weekly_plans
     WHERE user_id = r.id AND week_start = local_week;
    IF completions_total > 0 AND completions_done >= completions_total THEN
      INSERT INTO public.reminder_events
        (user_id, status, reason, personality, next_scheduled_at)
      VALUES (r.id, 'skipped', 'week_complete', personality, next_at);
      CONTINUE;
    END IF;

    -- Frequency cap / duplicate-day guard
    IF r.reminder_frequency = 'once' THEN
      IF r.last_reminder_week IS NOT NULL AND r.last_reminder_week >= local_week THEN
        INSERT INTO public.reminder_events
          (user_id, status, reason, personality, next_scheduled_at)
        VALUES (r.id, 'skipped', 'frequency_cap', personality, next_at);
        CONTINUE;
      END IF;
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.notifications n
         WHERE n.user_id = r.id
           AND n.type = 'plan_reminder'
           AND (n.created_at AT TIME ZONE COALESCE(r.reminder_timezone, 'UTC'))::date = local_date
      ) THEN
        INSERT INTO public.reminder_events
          (user_id, status, reason, personality, next_scheduled_at)
        VALUES (r.id, 'skipped', 'duplicate_day', personality, next_at);
        CONTINUE;
      END IF;
    END IF;

    is_inactive := r.last_activity_at IS NOT NULL
                   AND r.last_activity_at < now() - make_interval(days => COALESCE(r.inactivity_pause_days, 14));

    IF is_inactive THEN
      notif_title := 'We saved your spot';
      notif_body  := 'No pressure — open ILWIR when you''re ready. One small action restarts the week.';
    ELSIF personality = 'focused' THEN
      notif_title := 'Two missions. Pick one.';
      notif_body  := 'Open ILWIR, choose your sharpest mission, and start the timer.';
    ELSIF personality = 'competitive' THEN
      notif_title := 'Streak alive — protect it';
      notif_body  := 'Today is the difference between a 3-week and a 4-week run. Tick one mission now.';
    ELSIF personality = 'spiritual' THEN
      notif_title := 'Train with ikhlas';
      notif_body  := 'Allah sees the effort behind the rep. A small action today = barakah for the week.';
    ELSE
      notif_title := 'Your week of identity awaits';
      notif_body  := 'A calm nudge — tick off one Sport or Deen mission to keep your rhythm.';
    END IF;

    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (r.id, 'plan_reminder', notif_title, notif_body, '/profile');

    UPDATE public.profiles_private
       SET last_reminder_week = local_week
     WHERE id = r.id;

    INSERT INTO public.reminder_events
      (user_id, status, reason, personality, title, body, next_scheduled_at)
    VALUES (r.id, 'sent', 'delivered', personality, notif_title, notif_body, next_at);
  END LOOP;
END $$;