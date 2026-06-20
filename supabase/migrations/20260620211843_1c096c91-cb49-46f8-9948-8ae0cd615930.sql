
-- 1) attendance_audit_log: allow session host to read audit for their sessions
CREATE POLICY "Hosts can read attendance audit for their sessions"
ON public.attendance_audit_log
FOR SELECT
TO authenticated
USING (public.is_session_host(session_id, auth.uid()));

-- 2) session_change_log: allow session host to read change log for their sessions
CREATE POLICY "Hosts can read change log for their sessions"
ON public.session_change_log
FOR SELECT
TO authenticated
USING (public.is_session_host(session_id, auth.uid()));

-- 3) suppressed_emails: allow admins to read for auditing
CREATE POLICY "Admins can read suppressed emails"
ON public.suppressed_emails
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 4) chat-media storage bucket: require uploader to be host or participant of session
CREATE POLICY "chat-media participant insert"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'chat-media'
  AND (auth.uid())::text = (storage.foldername(name))[2]
  AND EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id::text = (storage.foldername(name))[1]
      AND (
        s.host_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.session_participants sp
          WHERE sp.session_id = s.id
            AND sp.user_id = auth.uid()
            AND sp.status = ANY (ARRAY['joined'::participant_status, 'attended'::participant_status])
        )
      )
  )
);
