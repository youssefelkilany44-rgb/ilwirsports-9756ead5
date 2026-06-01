
ALTER TABLE public.pwa_install_config
  ADD COLUMN IF NOT EXISTS max_reminders integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS reminder_interval_hours integer NOT NULL DEFAULT 24;
