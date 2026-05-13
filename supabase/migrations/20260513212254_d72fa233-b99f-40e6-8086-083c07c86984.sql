CREATE TABLE IF NOT EXISTS public.attendance_audit_log (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.session_participants(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL,
  action text NOT NULL,
  previous_status text,
  new_status text,
  note text,
  source text NOT NULL DEFAULT 'host_reconcile',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_aal_session_created
  ON public.attendance_audit_log(session_id, created_at DESC);

ALTER TABLE public.attendance_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "aal read host" ON public.attendance_audit_log;
CREATE POLICY "aal read host"
  ON public.attendance_audit_log
  FOR SELECT
  TO authenticated
  USING (
    public.is_session_host(session_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "aal insert host" ON public.attendance_audit_log;
CREATE POLICY "aal insert host"
  ON public.attendance_audit_log
  FOR INSERT
  TO authenticated
  WITH CHECK (
    actor_id = auth.uid()
    AND (
      public.is_session_host(session_id, auth.uid())
      OR public.has_role(auth.uid(), 'admin'::app_role)
    )
  );

ALTER PUBLICATION supabase_realtime ADD TABLE public.attendance_audit_log;