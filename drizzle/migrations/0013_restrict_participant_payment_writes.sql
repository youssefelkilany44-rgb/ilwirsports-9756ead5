REVOKE INSERT, UPDATE ON public.participant_payments FROM authenticated;

DROP POLICY IF EXISTS pp_insert_self ON public.participant_payments;

DROP POLICY IF EXISTS rls_restore_pp_insert_own ON public.participant_payments;

DROP POLICY IF EXISTS pp_update_host_or_owner ON public.participant_payments;

CREATE POLICY pp_update_host_or_admin ON public.participant_payments FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = participant_payments.session_id AND s.host_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = participant_payments.session_id AND s.host_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));