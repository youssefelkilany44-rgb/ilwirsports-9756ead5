ALTER TABLE public.user_sport_prefs
  ADD COLUMN IF NOT EXISTS session_energy text NOT NULL DEFAULT 'balanced',
  ADD COLUMN IF NOT EXISTS preferred_position text;

ALTER TABLE public.user_sport_prefs
  DROP CONSTRAINT IF EXISTS user_sport_prefs_session_energy_check;
ALTER TABLE public.user_sport_prefs
  ADD CONSTRAINT user_sport_prefs_session_energy_check
  CHECK (session_energy IN ('casual','balanced','competitive'));