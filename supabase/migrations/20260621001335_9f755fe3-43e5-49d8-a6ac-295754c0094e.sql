
-- Batch 3 Part 1: schema additions for verification celebration + support pinning

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS verified_trigger text,
  ADD COLUMN IF NOT EXISTS verification_celebrated_at timestamptz;

ALTER TABLE public.support_threads
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS notif_support_email boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_support_threads_pinned_unresolved
  ON public.support_threads (last_message_at DESC)
  WHERE is_pinned = true AND resolved_at IS NULL;
