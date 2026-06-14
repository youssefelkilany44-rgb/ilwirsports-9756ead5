
-- Fix: xp_self_award — block direct client INSERTs; award_xp RPC (SECURITY DEFINER) remains the only path
REVOKE INSERT ON public.xp_events FROM authenticated;
REVOKE INSERT ON public.xp_events FROM anon;

-- Fix: user_presence_anon_readable — restrict presence reads to signed-in users
DROP POLICY IF EXISTS presence_select_all ON public.user_presence;
CREATE POLICY presence_select_authenticated ON public.user_presence
  FOR SELECT TO authenticated USING (true);

-- Fix: discount_codes_notes_public — hide internal notes column from non-admin reads
REVOKE SELECT (notes) ON public.discount_codes FROM authenticated;
REVOKE SELECT (notes) ON public.discount_codes FROM anon;
-- Admins keep full access via the admin_all / rls_restore_dc_admin_all policies (service_role bypasses RLS).
