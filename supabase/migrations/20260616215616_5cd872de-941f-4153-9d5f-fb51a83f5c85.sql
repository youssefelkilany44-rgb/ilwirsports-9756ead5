DROP POLICY IF EXISTS "chat-media participant read" ON storage.objects;
CREATE POLICY "chat-media participant read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'chat-media'
  AND EXISTS (
    SELECT 1
    FROM public.sessions s
    WHERE s.id::text = (storage.foldername(name))[1]
      AND (
        s.host_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.session_participants sp
          WHERE sp.session_id = s.id
            AND sp.user_id = auth.uid()
            AND sp.status IN ('joined'::public.participant_status, 'attended'::public.participant_status)
        )
      )
  )
);

DROP POLICY IF EXISTS "chat-media owner read v1" ON storage.objects;

DROP POLICY IF EXISTS "manual_payments_host_read" ON storage.objects;
CREATE POLICY "manual_payments_host_read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'manual-payments'
  AND EXISTS (
    SELECT 1
    FROM public.sessions s
    WHERE s.id::text = (storage.foldername(name))[1]
      AND s.host_id = auth.uid()
  )
);