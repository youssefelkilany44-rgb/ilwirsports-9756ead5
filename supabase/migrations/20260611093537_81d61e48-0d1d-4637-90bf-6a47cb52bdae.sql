
-- Baseline RLS policies for RLS-enabled tables with zero policies.
-- app_secrets intentionally retains zero policies (service_role only).

-- A. Admin-only tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'admin_invites','attendance_audit_log','discount_codes','feature_flag_history',
    'notification_campaigns','payment_audit_logs','payment_refund_events',
    'scan_audit_log','session_change_log','session_email_dispatches',
    'session_qr_scan_attempts','store_audit_log','store_versions',
    'user_suspensions','verification_events'
  ]
  LOOP
    EXECUTE format($f$
      CREATE POLICY "admin_all" ON public.%I
      FOR ALL TO authenticated
      USING (public.has_role(auth.uid(),'admin'::app_role))
      WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));
    $f$, t);
  END LOOP;
END $$;

-- payment_message_reports: admin all + reporter SELECT own
CREATE POLICY "admin_all" ON public.payment_message_reports
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "reporter_select_own" ON public.payment_message_reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid());

-- B. Owner SELECT + admin ALL
CREATE POLICY "owner_select" ON public.payments
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "admin_all" ON public.payments
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

CREATE POLICY "owner_select" ON public.invite_short_codes
  FOR SELECT TO authenticated USING (created_by = auth.uid());
CREATE POLICY "admin_all" ON public.invite_short_codes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

CREATE POLICY "participant_select" ON public.share_referral_joins
  FOR SELECT TO authenticated
  USING (sharer_user_id = auth.uid() OR joined_user_id = auth.uid());
CREATE POLICY "admin_all" ON public.share_referral_joins
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

CREATE POLICY "owner_select" ON public.session_qr_nonces
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "admin_all" ON public.session_qr_nonces
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- C. Public catalog (published rows)
CREATE POLICY "public_read_published" ON public.store_collections
  FOR SELECT TO anon, authenticated USING (status = 'published');
CREATE POLICY "admin_all" ON public.store_collections
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

CREATE POLICY "public_read_published" ON public.store_homepage_sections
  FOR SELECT TO anon, authenticated USING (status = 'published');
CREATE POLICY "admin_all" ON public.store_homepage_sections
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- D. app_secrets intentionally without policies
COMMENT ON TABLE public.app_secrets IS
  'Service-role access only. RLS enabled with zero policies by design; no client role may read or write.';
