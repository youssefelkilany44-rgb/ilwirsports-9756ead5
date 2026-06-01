
-- Add reupload_requested status
ALTER TYPE payment_review_status ADD VALUE IF NOT EXISTS 'reupload_requested';

-- Audit log table
CREATE TABLE IF NOT EXISTS public.payment_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.participant_payments(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL,
  action text NOT NULL,
  previous_status text,
  new_status text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pal_session_idx ON public.payment_audit_logs(session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS pal_payment_idx ON public.payment_audit_logs(payment_id, created_at DESC);

ALTER TABLE public.payment_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "audit read host or admin"
ON public.payment_audit_logs FOR SELECT TO authenticated
USING (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "audit insert host or admin"
ON public.payment_audit_logs FOR INSERT TO authenticated
WITH CHECK (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role));

ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_audit_logs;
