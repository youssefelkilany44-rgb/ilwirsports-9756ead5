CREATE TABLE public.scan_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  scanner_id uuid,
  participant_id uuid,
  reason text NOT NULL,
  source text NOT NULL DEFAULT 'camera',
  payload_excerpt text,
  message text
);

CREATE INDEX scan_audit_log_session_created_idx
  ON public.scan_audit_log (session_id, created_at DESC);

ALTER TABLE public.scan_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "scan_audit read host or staff"
  ON public.scan_audit_log FOR SELECT
  TO authenticated
  USING (
    public.is_session_host(session_id, auth.uid())
    OR public.is_staff(auth.uid())
  );

CREATE POLICY "scan_audit insert host"
  ON public.scan_audit_log FOR INSERT
  TO authenticated
  WITH CHECK (
    scanner_id = auth.uid()
    AND (
      public.is_session_host(session_id, auth.uid())
      OR public.is_staff(auth.uid())
    )
  );

ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS attended_at timestamptz;

UPDATE public.session_participants
   SET attended_at = COALESCE(attended_at, moderated_at, confirmed_at, joined_at, now())
 WHERE status = 'attended' AND attended_at IS NULL;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sessions;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.session_participants;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

ALTER TABLE public.sessions REPLICA IDENTITY FULL;
ALTER TABLE public.session_participants REPLICA IDENTITY FULL;