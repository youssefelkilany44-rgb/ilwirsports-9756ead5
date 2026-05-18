
-- 1. Personality + activity columns
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS reminder_personality text
    NOT NULL DEFAULT 'gentle'
    CHECK (reminder_personality IN ('gentle','focused','competitive','spiritual')),
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz,
  ADD COLUMN IF NOT EXISTS inactivity_pause_days integer
    NOT NULL DEFAULT 14
    CHECK (inactivity_pause_days BETWEEN 1 AND 90);

-- 2. Helper to bump last_activity_at on mission completion / xp award
CREATE OR REPLACE FUNCTION public.touch_last_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _uid uuid;
BEGIN
  _uid := NEW.user_id;
  IF _uid IS NULL THEN RETURN NEW; END IF;
  UPDATE public.profiles_private
     SET last_activity_at = now()
   WHERE id = _uid;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_touch_activity_plan ON public.plan_item_completions;
CREATE TRIGGER trg_touch_activity_plan
  AFTER INSERT ON public.plan_item_completions
  FOR EACH ROW EXECUTE FUNCTION public.touch_last_activity();

DROP TRIGGER IF EXISTS trg_touch_activity_xp ON public.xp_events;
CREATE TRIGGER trg_touch_activity_xp
  AFTER INSERT ON public.xp_events
  FOR EACH ROW EXECUTE FUNCTION public.touch_last_activity();

-- 3. Adaptive + personality-aware reminder cron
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

    -- Prayer-window awareness (approximate local hour windows; avoids
    -- nudging within ~Fajr/Dhuhr/Asr/Maghrib/Isha bands).
    in_prayer_window := local_hour IN (5, 12, 15, 18, 19);
    IF in_prayer_window THEN CONTINUE; END IF;

    -- Adaptive: skip when this week's missions are already complete.
    SELECT count(*) INTO completions_done
      FROM public.plan_item_completions
     WHERE user_id = r.id AND week_start = local_week;
    SELECT count(*) INTO completions_total
      FROM public.weekly_plans
     WHERE user_id = r.id AND week_start = local_week;
    IF completions_total > 0 AND completions_done >= completions_total THEN
      CONTINUE;
    END IF;

    -- Frequency / duplicate-day guard.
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
      ) THEN CONTINUE; END IF;
    END IF;

    -- Inactivity: soften wording if user has been quiet past their threshold.
    is_inactive := r.last_activity_at IS NOT NULL
                   AND r.last_activity_at < now() - make_interval(days => COALESCE(r.inactivity_pause_days, 14));

    -- Personality copy bank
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
    ELSE -- gentle (default)
      notif_title := 'Your week of identity awaits';
      notif_body  := 'A calm nudge — tick off one Sport or Deen mission to keep your rhythm.';
    END IF;

    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (r.id, 'plan_reminder', notif_title, notif_body, '/profile');

    UPDATE public.profiles_private
       SET last_reminder_week = local_week
     WHERE id = r.id;
  END LOOP;
END $$;
