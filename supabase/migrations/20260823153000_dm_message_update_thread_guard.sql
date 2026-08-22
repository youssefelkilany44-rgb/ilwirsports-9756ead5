-- DM integrity: a sender must not be able to relocate a message into a thread
-- they are not part of.
--
-- Gap: the dm_messages INSERT policy requires
--   sender_id = auth.uid() AND is_dm_participant(thread_id, auth.uid())
-- but the UPDATE policy ("dm_messages update own", migration 20260603053807)
-- only checks sender_id = auth.uid() in USING and WITH CHECK. A sender can
-- therefore UPDATE one of their own messages SET thread_id = <someone else's
-- thread>, injecting a message (as themselves) into a private conversation
-- between two OTHER users — the INSERT guard is bypassed via UPDATE.
--
-- Fix: bring UPDATE in line with INSERT. USING requires the actor still be a
-- participant of the message's CURRENT thread; WITH CHECK requires them to be a
-- participant of the RESULTING thread — so a message can never be moved into a
-- thread the sender is not in. Legit edits/soft-deletes (thread_id unchanged)
-- keep working. Admin retains full access.

DROP POLICY IF EXISTS "dm_messages update own" ON public.dm_messages;
DROP POLICY IF EXISTS "rls_restore_dmm_update_sender" ON public.dm_messages;

CREATE POLICY "dm_messages update own"
  ON public.dm_messages FOR UPDATE TO authenticated
  USING (
    (sender_id = auth.uid() AND public.is_dm_participant(thread_id, auth.uid()))
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  )
  WITH CHECK (
    (sender_id = auth.uid() AND public.is_dm_participant(thread_id, auth.uid()))
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );
