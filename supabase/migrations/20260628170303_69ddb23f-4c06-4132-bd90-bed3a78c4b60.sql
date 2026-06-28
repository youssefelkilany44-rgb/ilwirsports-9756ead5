ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS reconfirmed_at timestamptz DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_session_participants_reconfirmed_at
  ON public.session_participants (session_id, reconfirmed_at);