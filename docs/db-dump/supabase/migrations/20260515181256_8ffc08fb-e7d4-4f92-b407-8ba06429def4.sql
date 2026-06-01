ALTER TABLE public.session_invites
  ADD CONSTRAINT session_invites_session_id_fkey
  FOREIGN KEY (session_id) REFERENCES public.sessions(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_session_invites_session_id ON public.session_invites(session_id);