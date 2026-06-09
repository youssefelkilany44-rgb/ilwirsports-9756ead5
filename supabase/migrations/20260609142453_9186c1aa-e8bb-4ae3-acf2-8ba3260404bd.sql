ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS hero_job_status text NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS hero_job_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS hero_job_error text;