
-- Financial
CREATE POLICY "rls_restore_orders_select_own" ON public.orders
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "rls_restore_orders_admin_all" ON public.orders
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_order_items_select_own" ON public.order_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.user_id = auth.uid()));
CREATE POLICY "rls_restore_order_items_admin_all" ON public.order_items
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_payments_select_own" ON public.payments
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "rls_restore_payments_admin_all" ON public.payments
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_pp_select_own" ON public.participant_payments
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "rls_restore_pp_select_host" ON public.participant_payments
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = session_id AND s.host_id = auth.uid()));
CREATE POLICY "rls_restore_pp_insert_own" ON public.participant_payments
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "rls_restore_pp_admin_all" ON public.participant_payments
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_pal_admin_select" ON public.payment_audit_logs
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_pm_select_own" ON public.payment_messages
  FOR SELECT TO authenticated USING (auth.uid() = sender_id);
CREATE POLICY "rls_restore_pm_insert_own" ON public.payment_messages
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = sender_id);
CREATE POLICY "rls_restore_pm_admin_all" ON public.payment_messages
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_pmr_select_own" ON public.payment_message_reports
  FOR SELECT TO authenticated USING (auth.uid() = reporter_id);
CREATE POLICY "rls_restore_pmr_admin_all" ON public.payment_message_reports
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_pre_admin_select" ON public.payment_refund_events
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_psa_admin_select" ON public.payment_scan_analytics
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- discount_codes: status enum uses 'published' as the live state
CREATE POLICY "rls_restore_dc_select_active" ON public.discount_codes
  FOR SELECT TO authenticated USING (status = 'published'::store_entity_status);
CREATE POLICY "rls_restore_dc_admin_all" ON public.discount_codes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

-- Identity / comms / admin
CREATE POLICY "rls_restore_ur_select_own" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "rls_restore_ur_admin_select" ON public.user_roles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "rls_restore_ur_admin_insert" ON public.user_roles
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "rls_restore_ur_admin_delete" ON public.user_roles
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_pp_priv_select_own" ON public.profiles_private
  FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "rls_restore_pp_priv_insert_own" ON public.profiles_private
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "rls_restore_pp_priv_update_own" ON public.profiles_private
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "rls_restore_dmt_select_participant" ON public.dm_threads
  FOR SELECT TO authenticated USING (auth.uid() IN (user_a, user_b));
CREATE POLICY "rls_restore_dmt_insert_participant" ON public.dm_threads
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IN (user_a, user_b));

CREATE POLICY "rls_restore_dmm_select_participant" ON public.dm_messages
  FOR SELECT TO authenticated
  USING (public.is_dm_participant(thread_id, auth.uid()));
CREATE POLICY "rls_restore_dmm_insert_sender" ON public.dm_messages
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = sender_id AND public.is_dm_participant(thread_id, auth.uid()));

CREATE POLICY "rls_restore_dmr_select_own" ON public.dm_reads
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "rls_restore_dmr_upsert_own" ON public.dm_reads
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "rls_restore_dmr_update_own" ON public.dm_reads
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "rls_restore_st_select_own" ON public.support_threads
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator'));
CREATE POLICY "rls_restore_st_insert_own" ON public.support_threads
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "rls_restore_st_update_staff" ON public.support_threads
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator'))
  WITH CHECK (auth.uid() = user_id OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator'));

CREATE POLICY "rls_restore_sm_select" ON public.support_messages
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(),'admin')
    OR public.has_role(auth.uid(),'moderator')
    OR EXISTS (SELECT 1 FROM public.support_threads t WHERE t.id = thread_id AND t.user_id = auth.uid())
  );
CREATE POLICY "rls_restore_sm_insert" ON public.support_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND (
      public.has_role(auth.uid(),'admin')
      OR public.has_role(auth.uid(),'moderator')
      OR EXISTS (SELECT 1 FROM public.support_threads t WHERE t.id = thread_id AND t.user_id = auth.uid())
    )
  );

CREATE POLICY "rls_restore_nd_select_own" ON public.notification_deliveries
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "rls_restore_nd_admin_select" ON public.notification_deliveries
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_us_select_own" ON public.user_suspensions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "rls_restore_us_admin_select" ON public.user_suspensions
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_ai_admin_select" ON public.admin_invites
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_esl_admin_select" ON public.email_send_log
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "rls_restore_ess_admin_select" ON public.email_send_state
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- email_unsubscribe_tokens intentionally has no user policies (server-only token flow)

CREATE POLICY "rls_restore_ce_admin_select" ON public.client_errors
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
