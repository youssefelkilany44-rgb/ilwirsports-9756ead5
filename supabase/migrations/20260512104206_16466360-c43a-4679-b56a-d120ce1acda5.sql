
-- 1. Create profiles_private table for sensitive fields
CREATE TABLE IF NOT EXISTS public.profiles_private (
  id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  phone text,
  location text,
  jersey_size text,
  prayer_streak_optin boolean NOT NULL DEFAULT false,
  reminder_time time without time zone NOT NULL DEFAULT '09:00:00',
  reminder_timezone text NOT NULL DEFAULT 'UTC',
  reminders_enabled boolean NOT NULL DEFAULT true,
  reminder_frequency text NOT NULL DEFAULT 'daily',
  expiry_alert_days integer NOT NULL DEFAULT 7,
  last_reminder_week date,
  reward_expiry_alerts_enabled boolean NOT NULL DEFAULT true,
  expiry_alert_channel text NOT NULL DEFAULT 'in_app',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles_private ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_private read self"
  ON public.profiles_private FOR SELECT TO authenticated
  USING (id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "profiles_private update self"
  ON public.profiles_private FOR UPDATE TO authenticated
  USING (id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "profiles_private insert self"
  ON public.profiles_private FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role));

-- 2. Backfill existing data
INSERT INTO public.profiles_private (
  id, phone, location, jersey_size, prayer_streak_optin,
  reminder_time, reminder_timezone, reminders_enabled, reminder_frequency,
  expiry_alert_days, last_reminder_week, reward_expiry_alerts_enabled, expiry_alert_channel
)
SELECT
  id, phone, location, jersey_size, prayer_streak_optin,
  reminder_time, reminder_timezone, reminders_enabled, reminder_frequency,
  expiry_alert_days, last_reminder_week, reward_expiry_alerts_enabled, expiry_alert_channel
FROM public.profiles
ON CONFLICT (id) DO NOTHING;

-- 3. Trigger so new profiles auto-create private row
CREATE OR REPLACE FUNCTION public.create_profile_private()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles_private (id) VALUES (NEW.id)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_create_private ON public.profiles;
CREATE TRIGGER profiles_create_private
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.create_profile_private();

-- 4. Update send_weekly_plan_reminders to read from private table
CREATE OR REPLACE FUNCTION public.send_weekly_plan_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record;
DECLARE local_date date;
DECLARE local_week date;
BEGIN
  FOR r IN
    SELECT p.id,
           pp.reminder_time, pp.reminder_timezone,
           pp.reminder_frequency, pp.last_reminder_week
    FROM public.profiles p
    JOIN public.profiles_private pp ON pp.id = p.id
    WHERE p.onboarded = true
      AND COALESCE(pp.reminders_enabled, true) = true
      AND to_char((now() AT TIME ZONE COALESCE(pp.reminder_timezone, 'UTC'))::time, 'HH24:MI') BETWEEN
          to_char(COALESCE(pp.reminder_time, '09:00'::time), 'HH24:MI')
          AND to_char(COALESCE(pp.reminder_time, '09:00'::time) + interval '14 minutes', 'HH24:MI')
  LOOP
    local_date := (now() AT TIME ZONE COALESCE(r.reminder_timezone, 'UTC'))::date;
    local_week := date_trunc('week', local_date)::date;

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

    UPDATE public.profiles_private SET last_reminder_week = local_week WHERE id = r.id;
  END LOOP;
END;
$function$;

-- 5. Drop sensitive columns from profiles
ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS phone,
  DROP COLUMN IF EXISTS location,
  DROP COLUMN IF EXISTS jersey_size,
  DROP COLUMN IF EXISTS prayer_streak_optin,
  DROP COLUMN IF EXISTS reminder_time,
  DROP COLUMN IF EXISTS reminder_timezone,
  DROP COLUMN IF EXISTS reminders_enabled,
  DROP COLUMN IF EXISTS reminder_frequency,
  DROP COLUMN IF EXISTS expiry_alert_days,
  DROP COLUMN IF EXISTS last_reminder_week,
  DROP COLUMN IF EXISTS reward_expiry_alerts_enabled,
  DROP COLUMN IF EXISTS expiry_alert_channel;

-- 6. Tighten reward_unlocks: drop client INSERT policy (server-only)
DROP POLICY IF EXISTS "reward_unlocks insert own" ON public.reward_unlocks;

-- 7. Gallery albums: restrict SELECT
DROP POLICY IF EXISTS "albums read" ON public.gallery_albums;
CREATE POLICY "albums read"
  ON public.gallery_albums FOR SELECT TO authenticated
  USING (
    is_public = true
    OR created_by = auth.uid()
    OR (club_id IS NOT NULL AND is_club_member(club_id, auth.uid()))
    OR has_role(auth.uid(), 'admin'::app_role)
  );

-- 8. Session chat reads: restrict SELECT to participants/host/self
DROP POLICY IF EXISTS "reads read" ON public.session_chat_reads;
CREATE POLICY "reads read"
  ON public.session_chat_reads FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR is_session_participant(session_id, auth.uid())
    OR is_session_host(session_id, auth.uid())
  );

-- 9. Make chat-media bucket private and require participant for SELECT
UPDATE storage.buckets SET public = false WHERE id = 'chat-media';

DROP POLICY IF EXISTS "chat-media public read" ON storage.objects;
CREATE POLICY "chat-media participant read"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND (
      (auth.uid())::text = (storage.foldername(name))[2]
      OR is_session_participant(((storage.foldername(name))[1])::uuid, auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.sessions s
        WHERE s.id = ((storage.foldername(name))[1])::uuid
          AND s.host_id = auth.uid()
      )
    )
  );
