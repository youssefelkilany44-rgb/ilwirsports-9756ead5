DROP POLICY IF EXISTS "participant_sides readable by signed in" ON public.session_participant_sides;
CREATE POLICY "participant_sides readable by session viewers" ON public.session_participant_sides
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.can_view_session(session_id, auth.uid()) OR public.has_role(auth.uid(),'admin'::app_role));

DROP POLICY IF EXISTS "flex_match_attendance readable by signed in" ON public.flex_match_attendance;
CREATE POLICY "flex_match_attendance readable by participants" ON public.flex_match_attendance
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR public.has_role(auth.uid(),'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.flex_matches m
    JOIN public.league_seasons s ON s.id = m.season_id
    JOIN public.leagues l ON l.id = s.league_id
    WHERE m.id = flex_match_attendance.match_id
      AND (l.organizer_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.flex_players p
                   WHERE p.user_id = auth.uid()
                     AND p.id IN (m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id)))
  )
);

DROP POLICY IF EXISTS "Authed users can read reactions" ON public.flex_feed_reactions;
CREATE POLICY "Season members can read reactions" ON public.flex_feed_reactions
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR public.has_role(auth.uid(),'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.flex_matches m
    JOIN public.league_seasons s ON s.id = m.season_id
    JOIN public.leagues l ON l.id = s.league_id
    WHERE m.id = flex_feed_reactions.match_id
      AND (l.organizer_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.flex_players p WHERE p.season_id = m.season_id AND p.user_id = auth.uid()))
  )
);