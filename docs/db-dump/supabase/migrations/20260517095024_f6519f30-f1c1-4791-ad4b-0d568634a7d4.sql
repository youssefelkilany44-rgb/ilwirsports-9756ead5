ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS sport_settings jsonb NOT NULL DEFAULT '{}'::jsonb;