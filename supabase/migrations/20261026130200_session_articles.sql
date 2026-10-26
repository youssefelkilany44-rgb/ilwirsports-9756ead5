SET lock_timeout = '8s';

ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS session_id uuid NULL
  REFERENCES public.sessions(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS articles_session_id_unique_idx
  ON public.articles (session_id)
  WHERE session_id IS NOT NULL;
