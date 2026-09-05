ALTER FUNCTION public.league_squad_lock_window() SET search_path = public;

DROP POLICY IF EXISTS "league roster read" ON public.league_team_players;
CREATE POLICY "league roster read" ON public.league_team_players
  FOR SELECT TO authenticated
  USING (true);

REVOKE SELECT ON public.league_team_players FROM anon;