-- Golden Session: additive schema
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'golden_session';

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS is_golden boolean NOT NULL DEFAULT false;

-- Helper index for the weekly picker + daily award lookups
CREATE INDEX IF NOT EXISTS idx_sessions_is_golden_active
  ON public.sessions (start_at)
  WHERE is_golden = true AND status <> 'cancelled';