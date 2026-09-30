DROP POLICY IF EXISTS "flex_matches readable by signed in" ON public.flex_matches;
CREATE POLICY "flex_matches readable in season" ON public.flex_matches
FOR SELECT TO authenticated
USING (
  public.is_flex_season_member(season_id, auth.uid())
  OR public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = flex_matches.season_id AND l.organizer_id = auth.uid()
  )
);