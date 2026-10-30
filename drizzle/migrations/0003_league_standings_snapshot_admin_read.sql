SET lock_timeout = '8s';
DROP POLICY IF EXISTS "Public read league standings snapshot" ON public.league_standings_snapshot;
DROP POLICY IF EXISTS "Admins read league standings snapshot" ON public.league_standings_snapshot;
CREATE POLICY "Admins read league standings snapshot"
  ON public.league_standings_snapshot FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role));