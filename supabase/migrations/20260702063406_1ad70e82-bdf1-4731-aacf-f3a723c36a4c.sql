
-- 1) Hide remaining sensitive profile columns from anon/authenticated Data API
REVOKE SELECT (payout_bank_verified_at, phone, phone_verified_at)
  ON public.profiles FROM anon, authenticated;

-- 2) Scope session_mvp_awards SELECT to viewers of the session
DROP POLICY IF EXISTS "MVP awards readable by authenticated" ON public.session_mvp_awards;

CREATE POLICY "MVP awards readable by session viewers"
  ON public.session_mvp_awards
  FOR SELECT
  TO authenticated
  USING (public.can_view_session(session_id, auth.uid()));
