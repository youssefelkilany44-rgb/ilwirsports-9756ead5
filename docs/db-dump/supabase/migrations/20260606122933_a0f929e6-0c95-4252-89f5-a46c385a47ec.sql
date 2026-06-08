
-- 1) pwa_user_install: scope policy to the owning authenticated user
DROP POLICY IF EXISTS "pwa user install all" ON public.pwa_user_install;

REVOKE ALL ON public.pwa_user_install FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pwa_user_install TO authenticated;
GRANT ALL ON public.pwa_user_install TO service_role;

CREATE POLICY "pwa_user_install self select"
  ON public.pwa_user_install
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "pwa_user_install self insert"
  ON public.pwa_user_install
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "pwa_user_install self update"
  ON public.pwa_user_install
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "pwa_user_install self delete"
  ON public.pwa_user_install
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- 2) sessions.qr_token: revoke column-level SELECT from clients
REVOKE SELECT (qr_token) ON public.sessions FROM authenticated, anon;
