-- club_members: scope reads
DROP POLICY IF EXISTS "club_members read" ON public.club_members;
CREATE POLICY "club_members read" ON public.club_members
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR public.is_club_member(club_id, auth.uid())
  OR public.is_club_admin(club_id, auth.uid())
  OR public.has_role(auth.uid(), 'admin'::app_role)
  OR EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_members.club_id AND c.is_public)
);

-- user_sports: scope reads to self / public profiles / admins
DROP POLICY IF EXISTS "user_sports read" ON public.user_sports;
CREATE POLICY "user_sports read" ON public.user_sports
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR public.has_role(auth.uid(), 'admin'::app_role)
  OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = user_sports.user_id AND p.is_public)
);

-- user_presence: use auth.uid()
DROP POLICY IF EXISTS presence_insert_own ON public.user_presence;
CREATE POLICY presence_insert_own ON public.user_presence
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS presence_update_own ON public.user_presence;
CREATE POLICY presence_update_own ON public.user_presence
FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- flex_matches: mirror USING in WITH CHECK
DROP POLICY IF EXISTS "flex_matches side or organizer update" ON public.flex_matches;
CREATE POLICY "flex_matches side or organizer update" ON public.flex_matches
FOR UPDATE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.flex_players p
          WHERE p.id = ANY (ARRAY[flex_matches.side_a_player_id, flex_matches.side_b_player_id])
            AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
             WHERE s.id = flex_matches.season_id
               AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role)))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.flex_players p
          WHERE p.id = ANY (ARRAY[flex_matches.side_a_player_id, flex_matches.side_b_player_id])
            AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
             WHERE s.id = flex_matches.season_id
               AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role)))
);

-- flex_match_results: mirror USING in WITH CHECK
DROP POLICY IF EXISTS "flex_match_results opponent or organizer update" ON public.flex_match_results;
CREATE POLICY "flex_match_results opponent or organizer update" ON public.flex_match_results
FOR UPDATE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.flex_matches m
          JOIN public.flex_players p ON (p.id = m.side_a_player_id OR p.id = m.side_b_player_id)
          WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.flex_matches m
             JOIN public.league_seasons s ON s.id = m.season_id
             JOIN public.leagues l ON l.id = s.league_id
             WHERE m.id = flex_match_results.match_id
               AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role)))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.flex_matches m
          JOIN public.flex_players p ON (p.id = m.side_a_player_id OR p.id = m.side_b_player_id)
          WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.flex_matches m
             JOIN public.league_seasons s ON s.id = m.season_id
             JOIN public.leagues l ON l.id = s.league_id
             WHERE m.id = flex_match_results.match_id
               AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role)))
);