ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS reward_expiry_alerts_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS expiry_alert_channel text NOT NULL DEFAULT 'in_app';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_expiry_alert_channel_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_expiry_alert_channel_check
  CHECK (expiry_alert_channel IN ('in_app','email','push'));