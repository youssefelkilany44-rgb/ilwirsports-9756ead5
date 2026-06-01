ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS guidelines_version_accepted TEXT,
  ADD COLUMN IF NOT EXISTS guidelines_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS legal_accepted_ip TEXT,
  ADD COLUMN IF NOT EXISTS legal_accepted_region TEXT,
  ADD COLUMN IF NOT EXISTS legal_accepted_language TEXT,
  ADD COLUMN IF NOT EXISTS legal_accepted_device TEXT;