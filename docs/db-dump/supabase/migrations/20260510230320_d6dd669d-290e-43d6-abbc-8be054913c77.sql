ALTER TABLE public.user_deen_settings
  ADD COLUMN IF NOT EXISTS prayer_reminder_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS dhikr_reminder_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS dua_reminder_enabled boolean NOT NULL DEFAULT true;