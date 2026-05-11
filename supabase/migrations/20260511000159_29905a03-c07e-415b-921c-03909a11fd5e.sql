ALTER TABLE public.user_deen_settings
  ADD COLUMN IF NOT EXISTS haptic_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS dua_swipe_sensitivity text NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS last_dua_index integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_dua_category text NOT NULL DEFAULT 'all';

ALTER TABLE public.user_deen_settings
  DROP CONSTRAINT IF EXISTS user_deen_settings_swipe_sensitivity_chk;
ALTER TABLE public.user_deen_settings
  ADD CONSTRAINT user_deen_settings_swipe_sensitivity_chk
  CHECK (dua_swipe_sensitivity IN ('low','medium','high'));