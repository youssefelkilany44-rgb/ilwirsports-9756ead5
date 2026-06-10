
-- participant_payments
CREATE POLICY "pp_select_owner_or_host" ON public.participant_payments
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = participant_payments.session_id AND s.host_id = auth.uid())
  );

CREATE POLICY "pp_insert_self" ON public.participant_payments
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "pp_update_host_or_owner" ON public.participant_payments
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = participant_payments.session_id AND s.host_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = participant_payments.session_id AND s.host_id = auth.uid())
  );

-- payment_messages (participant_id refs participant_payments.id)
CREATE POLICY "pm_select_participant_or_host" ON public.payment_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.participant_payments pp
      WHERE pp.id = payment_messages.participant_id
        AND (pp.user_id = auth.uid()
             OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = pp.session_id AND s.host_id = auth.uid()))
    )
  );

CREATE POLICY "pm_insert_sender_in_thread" ON public.payment_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1 FROM public.participant_payments pp
      WHERE pp.id = payment_messages.participant_id
        AND (pp.user_id = auth.uid()
             OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = pp.session_id AND s.host_id = auth.uid()))
    )
  );

CREATE POLICY "pm_update_sender" ON public.payment_messages
  FOR UPDATE TO authenticated
  USING (auth.uid() = sender_id)
  WITH CHECK (auth.uid() = sender_id);

-- session_invite_joins
CREATE POLICY "sij_insert_self" ON public.session_invite_joins
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "sij_select_joiner_owner_or_host" ON public.session_invite_joins
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.session_invites i WHERE i.id = session_invite_joins.invite_id AND i.created_by = auth.uid())
    OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = session_invite_joins.session_id AND s.host_id = auth.uid())
  );
