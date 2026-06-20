-- Restore participant-scoped SELECT on session_chat_reactions.
-- Currently only "Users manage own chat reactions" (FOR ALL, user_id = auth.uid()) exists,
-- which means a user can only see their OWN reactions — other participants' reactions
-- are invisible, breaking the reaction UX on shared messages.

DROP POLICY IF EXISTS "Session participants read reactions" ON public.session_chat_reactions;
CREATE POLICY "Session participants read reactions"
ON public.session_chat_reactions
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.session_chat_messages m
    WHERE m.id = session_chat_reactions.message_id
      AND (
        public.is_session_participant(m.session_id, auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.sessions s
          WHERE s.id = m.session_id AND s.host_id = auth.uid()
        )
      )
  )
);