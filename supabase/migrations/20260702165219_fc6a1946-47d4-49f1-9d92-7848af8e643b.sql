CREATE TABLE public.personal_motivation_errors (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason TEXT NOT NULL,
  request_id TEXT,
  session_id TEXT,
  user_id UUID,
  path TEXT,
  method TEXT,
  user_agent TEXT,
  surface TEXT,
  message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.personal_motivation_errors TO authenticated;
GRANT ALL ON public.personal_motivation_errors TO service_role;

ALTER TABLE public.personal_motivation_errors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read motivation errors"
  ON public.personal_motivation_errors
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE INDEX idx_pme_at ON public.personal_motivation_errors (at DESC);
CREATE INDEX idx_pme_reason ON public.personal_motivation_errors (reason);

-- Retention: keep last 30 days, capped at 500 rows.
CREATE OR REPLACE FUNCTION public.prune_personal_motivation_errors()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.personal_motivation_errors
   WHERE at < now() - INTERVAL '30 days';
  DELETE FROM public.personal_motivation_errors
   WHERE id IN (
     SELECT id FROM public.personal_motivation_errors
      ORDER BY at DESC OFFSET 500
   );
END;
$$;