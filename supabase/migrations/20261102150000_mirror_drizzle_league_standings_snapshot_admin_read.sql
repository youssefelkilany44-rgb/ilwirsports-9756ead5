-- Mirror of drizzle/migrations/0003_league_standings_snapshot_admin_read.sql.
-- The Lovable platform already applied this policy. Reconcile tracking only
-- when the policy, role and expression below match the target database.
-- Verification: SELECT policyname, roles, cmd, qual FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'league_standings_snapshot';
SET lock_timeout = '8s';

DROP POLICY IF EXISTS "Public read league standings snapshot" ON public.league_standings_snapshot;
DROP POLICY IF EXISTS "Admins read league standings snapshot" ON public.league_standings_snapshot;
CREATE POLICY "Admins read league standings snapshot"
  ON public.league_standings_snapshot FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role));
