
CREATE TABLE public.push_dispatch_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  token_tail text NOT NULL,
  platform text,
  category text,
  title text,
  source text,
  ok boolean NOT NULL,
  status_code integer,
  error text,
  invalid_token boolean NOT NULL DEFAULT false,
  notification_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pda_created ON public.push_dispatch_attempts (created_at DESC);
CREATE INDEX idx_pda_user_created ON public.push_dispatch_attempts (user_id, created_at DESC);

GRANT SELECT ON public.push_dispatch_attempts TO authenticated;
GRANT ALL ON public.push_dispatch_attempts TO service_role;

ALTER TABLE public.push_dispatch_attempts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admins read push attempts"
  ON public.push_dispatch_attempts
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));
