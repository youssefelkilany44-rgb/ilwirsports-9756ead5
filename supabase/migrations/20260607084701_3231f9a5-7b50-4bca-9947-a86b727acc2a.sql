GRANT SELECT, INSERT, DELETE ON public.dm_message_reactions TO authenticated;
GRANT ALL ON public.dm_message_reactions TO service_role;

DROP POLICY IF EXISTS "Participants can view reactions" ON public.dm_message_reactions;
CREATE POLICY "Participants can view reactions"
  ON public.dm_message_reactions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.dm_messages m
      JOIN public.dm_threads t ON t.id = m.thread_id
      WHERE m.id = dm_message_reactions.message_id
        AND (auth.uid() = t.user_a OR auth.uid() = t.user_b)
    )
  );

DROP POLICY IF EXISTS "Participants can add their own reactions" ON public.dm_message_reactions;
CREATE POLICY "Participants can add their own reactions"
  ON public.dm_message_reactions FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.dm_messages m
      JOIN public.dm_threads t ON t.id = m.thread_id
      WHERE m.id = dm_message_reactions.message_id
        AND (auth.uid() = t.user_a OR auth.uid() = t.user_b)
    )
  );

DROP POLICY IF EXISTS "Users can remove their own reactions" ON public.dm_message_reactions;
CREATE POLICY "Users can remove their own reactions"
  ON public.dm_message_reactions FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);