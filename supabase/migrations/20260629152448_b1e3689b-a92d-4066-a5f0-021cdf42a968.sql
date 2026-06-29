
-- 1) profiles_payout_fields_public: revoke sensitive payout column reads
REVOKE SELECT (payout_bank_name, payout_holder_name, payout_bank_account_last4, payout_bank_account_encrypted)
  ON public.profiles FROM anon, authenticated;

-- 2) session_mvp_awards_fully_public: restrict to authenticated
DROP POLICY IF EXISTS "MVP awards are publicly readable" ON public.session_mvp_awards;
CREATE POLICY "MVP awards readable by authenticated"
  ON public.session_mvp_awards
  FOR SELECT
  TO authenticated
  USING (true);

-- 3) discount_codes_active_code_leak: drop broad authenticated SELECT of active codes
DROP POLICY IF EXISTS rls_restore_dc_select_active ON public.discount_codes;

-- 4) organizer_applications_whatsapp_exposed: defense-in-depth column revoke
--    Policy already restricts rows to owner/admin; revoking column SELECT from
--    anon/authenticated ensures future policy broadening cannot leak phone/IG
--    handles without an explicit re-grant.
REVOKE SELECT (whatsapp, ig_handle) ON public.organizer_applications FROM anon, authenticated;
