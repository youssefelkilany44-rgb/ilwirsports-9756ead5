CREATE TABLE public.session_validation_celebrations (
  session_id UUID NOT NULL PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  host_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  celebrated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.session_validation_celebrations TO authenticated;
GRANT ALL ON public.session_validation_celebrations TO service_role;

ALTER TABLE public.session_validation_celebrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Host can view own session validation celebration"
  ON public.session_validation_celebrations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = host_id);

CREATE POLICY "Host can insert own session validation celebration"
  ON public.session_validation_celebrations
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = host_id);

CREATE INDEX idx_svc_host ON public.session_validation_celebrations(host_id);