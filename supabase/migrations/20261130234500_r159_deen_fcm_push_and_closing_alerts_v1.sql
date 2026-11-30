-- R159: Deen prayer closing-soon alert lead time (minutes before window closes; 0 = off).
-- Forward-only, idempotent, lock-bounded DDL.
SET lock_timeout = '3s';
SET statement_timeout = '30s';

ALTER TABLE public.user_deen_settings
  ADD COLUMN IF NOT EXISTS prayer_closing_alert_minutes integer NOT NULL DEFAULT 15
  CHECK (prayer_closing_alert_minutes >= 0 AND prayer_closing_alert_minutes <= 60);

COMMENT ON COLUMN public.user_deen_settings.prayer_closing_alert_minutes IS
  'Minutes before a prayer window closes (e.g. Syuruk/Asr/Maghrib/Isha) to trigger closed-app FCM push alerts; 0 disables.';
