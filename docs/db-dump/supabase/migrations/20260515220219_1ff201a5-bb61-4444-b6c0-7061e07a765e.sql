ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS prayer_reminders_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS checkin_reminders_enabled boolean NOT NULL DEFAULT true;