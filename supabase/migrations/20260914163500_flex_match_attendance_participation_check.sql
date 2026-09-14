-- ============================================================================
-- Security fix: flex_match_attendance INSERT must verify match participation
-- ============================================================================
-- Finding: the INSERT policy only checked user_id = auth.uid(), so any
-- authenticated user could insert a self-attendance row for ANY match. With an
-- alt account the count(*) >= required_attendance branch in the attendance
-- trigger is satisfied and the match flips to 'attended' with zero QR evidence.
--
-- Fix: require the inserting user to be a registered player (side_a, side_b,
-- or doubles partner) in the specific match. Organizers/admins retain override.
-- ============================================================================

DROP POLICY IF EXISTS "flex_match_attendance self or organizer insert"
  ON public.flex_match_attendance;

CREATE POLICY "flex_match_attendance participant or organizer insert"
  ON public.flex_match_attendance FOR INSERT TO authenticated
  WITH CHECK (
    (
      user_id = auth.uid()
      AND EXISTS (
        SELECT 1 FROM public.flex_matches m
        WHERE m.id = flex_match_attendance.match_id
          AND (
            EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = m.side_a_player_id AND p.user_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = m.side_b_player_id AND p.user_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = m.partner_a_id  AND p.user_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = m.partner_b_id  AND p.user_id = auth.uid())
          )
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.flex_matches m
      JOIN public.league_seasons s ON s.id = m.season_id
      JOIN public.leagues l ON l.id = s.league_id
      WHERE m.id = flex_match_attendance.match_id
        AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role))
    )
  );
