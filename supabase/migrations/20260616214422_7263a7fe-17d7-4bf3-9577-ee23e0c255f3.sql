-- Fix 1: Remove the broken 'chat-media owner read v1' policy whose folder[1]=auth.uid()
-- check could never legitimately match (folder[1] is the session_id, not a user id).
-- Participant reads are already enforced by the 'chat-media participant read' policy.
DROP POLICY IF EXISTS "chat-media owner read v1" ON storage.objects;

-- Fix 2: Allow session hosts to read participant-uploaded payment proofs in the
-- manual-payments bucket. Path shape: <session_id>/<user_id>/<file>, so folder[1]
-- is the session_id and we join against sessions.host_id.
DROP POLICY IF EXISTS "manual_payments_host_read" ON storage.objects;
CREATE POLICY "manual_payments_host_read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'manual-payments'
  AND EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id::text = (storage.foldername(name))[1]
      AND s.host_id = auth.uid()
  )
);