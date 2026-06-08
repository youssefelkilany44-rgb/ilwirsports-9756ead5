CREATE TABLE IF NOT EXISTS public.auth_event_log (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  event TEXT NOT NULL,
  email TEXT,
  error_code TEXT,
  error_message TEXT,
  ip TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_event_log_created_at_idx
  ON public.auth_event_log (created_at DESC);
CREATE INDEX IF NOT EXISTS auth_event_log_event_idx
  ON public.auth_event_log (event);
CREATE INDEX IF NOT EXISTS auth_event_log_email_idx
  ON public.auth_event_log (email);

GRANT SELECT, INSERT ON public.auth_event_log TO authenticated;
GRANT ALL ON public.auth_event_log TO service_role;

ALTER TABLE public.auth_event_log ENABLE ROW LEVEL SECURITY;

-- Only admins can read the log (uses existing has_role security-definer fn)
CREATE POLICY "Admins can read auth event log"
  ON public.auth_event_log
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Nobody can write from the client; inserts go through service_role
-- (the logAuthEvent server fn uses supabaseAdmin which bypasses RLS).
-- No INSERT policy = no client inserts allowed.