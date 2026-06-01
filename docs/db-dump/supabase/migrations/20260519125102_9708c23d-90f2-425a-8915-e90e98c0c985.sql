
CREATE TABLE IF NOT EXISTS public.session_email_dispatches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  host_id uuid NOT NULL,
  template_name text NOT NULL,
  recipient_count integer NOT NULL DEFAULT 0,
  skipped_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sed_session_created
  ON public.session_email_dispatches (session_id, created_at DESC);

ALTER TABLE public.session_email_dispatches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Host can view their session email log"
  ON public.session_email_dispatches
  FOR SELECT
  TO authenticated
  USING (host_id = auth.uid());
