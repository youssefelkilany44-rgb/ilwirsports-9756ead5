
-- Stage 2 rollout: per-session feature flag, manual review queue, verification monitoring.

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS payment_verification_enabled boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.sessions.payment_verification_enabled IS
  'Stage 2 OCR/AI receipt analysis opt-in (controlled rollout flag).';

ALTER TABLE public.participant_payments
  ADD COLUMN IF NOT EXISTS manual_review_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS manual_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS manual_reviewed_by uuid;

ALTER TABLE public.participant_payments
  DROP CONSTRAINT IF EXISTS participant_payments_manual_review_status_check;
ALTER TABLE public.participant_payments
  ADD CONSTRAINT participant_payments_manual_review_status_check
  CHECK (manual_review_status IN ('none','needs_review','reviewed'));

CREATE INDEX IF NOT EXISTS pp_session_manual_review_idx
  ON public.participant_payments(session_id)
  WHERE manual_review_status = 'needs_review';

-- Verification monitoring events
CREATE TABLE IF NOT EXISTS public.verification_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE,
  payment_id uuid REFERENCES public.participant_payments(id) ON DELETE SET NULL,
  user_id uuid,
  kind text NOT NULL,
  severity text NOT NULL DEFAULT 'info',
  message text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS verification_events_kind_time_idx
  ON public.verification_events(kind, created_at DESC);
CREATE INDEX IF NOT EXISTS verification_events_session_idx
  ON public.verification_events(session_id, created_at DESC);

ALTER TABLE public.verification_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ve admin select" ON public.verification_events;
CREATE POLICY "ve admin select" ON public.verification_events
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'super_admin')
    OR (session_id IS NOT NULL AND public.is_session_host(session_id, auth.uid()))
  );

-- No INSERT policy: writes go through SECURITY DEFINER RPC only.

CREATE OR REPLACE FUNCTION public.log_verification_event(
  _session_id uuid,
  _payment_id uuid,
  _kind text,
  _severity text DEFAULT 'info',
  _message text DEFAULT NULL,
  _metadata jsonb DEFAULT '{}'::jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF _kind IS NULL OR length(_kind) > 64 THEN
    RAISE EXCEPTION 'Invalid kind';
  END IF;
  IF _severity NOT IN ('info','warn','error') THEN _severity := 'info'; END IF;
  INSERT INTO public.verification_events(
    session_id, payment_id, user_id, kind, severity, message, metadata
  ) VALUES (
    _session_id, _payment_id, auth.uid(), _kind, _severity,
    left(coalesce(_message,''), 500), coalesce(_metadata,'{}'::jsonb)
  ) RETURNING id INTO _id;
  RETURN _id;
END $$;

REVOKE ALL ON FUNCTION public.log_verification_event(uuid,uuid,text,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_verification_event(uuid,uuid,text,text,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.verification_stats(_since timestamptz)
RETURNS TABLE(kind text, severity text, total bigint, sessions bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT kind, severity, count(*)::bigint AS total,
         count(distinct session_id)::bigint AS sessions
  FROM public.verification_events
  WHERE created_at >= _since
    AND (
      public.has_role(auth.uid(),'admin')
      OR public.has_role(auth.uid(),'super_admin')
    )
  GROUP BY kind, severity
  ORDER BY total DESC
$$;

REVOKE ALL ON FUNCTION public.verification_stats(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verification_stats(timestamptz) TO authenticated;
