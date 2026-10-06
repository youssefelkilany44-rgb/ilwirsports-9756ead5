-- Spec 017 — Flex void reversal (D-050) + match read scope (D-043).
-- Forward-only, idempotent. Apply with lock_timeout and a dry run first.
BEGIN;
SET LOCAL lock_timeout = '8s';

-- ─────────────────────────────────────────────────────────────────────────────
-- D-050: voiding a match must undo its effect. Before this, voidFlexMatch called
-- a non-existent RPC inside a swallowed catch, so standings and ratings kept the
-- voided result. This function:
--   1. restores each player's rating / RD to the value recorded BEFORE the match
--      (flex_rating_history.rating_before / rd_before), only if no later rated
--      match exists for that player in the season (otherwise it refuses — a
--      rewind would silently corrupt every later rating);
--   2. rebuilds the season's flex_standings from the remaining confirmed /
--      auto_confirmed results of non-void matches (same KOTAM points as
--      flex_apply_confirmed_result);
--   3. removes the match's Honours XP rows (Honours never mint reward points);
--   4. deletes the match's rating history rows.
-- It RAISES on any inconsistency so the caller can surface it.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.flex_void_match_effects(_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  m        public.flex_matches%ROWTYPE;
  h        record;
  later    int;
  restored int := 0;
  xp_gone  int := 0;
  league_sport text;
  sport_row public.flex_sport_config%ROWTYPE;
  win_pts numeric := 3; loss_pts numeric := 1; set_bonus numeric := 1;
BEGIN
  SELECT * INTO m FROM public.flex_matches WHERE id = _match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'match_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF m.status IS DISTINCT FROM 'void' THEN
    RAISE EXCEPTION 'match_not_void: void the match before reversing its effects' USING ERRCODE = 'P0001';
  END IF;

  -- 1. ratings
  PERFORM set_config('ilwir.flex_rating_apply', 'on', true);
  FOR h IN
    SELECT * FROM public.flex_rating_history WHERE match_id = _match_id
  LOOP
    SELECT count(*) INTO later
      FROM public.flex_rating_history x
     WHERE x.season_id = h.season_id AND x.user_id = h.user_id
       AND x.match_id <> _match_id AND x.computed_at > h.computed_at;
    IF later > 0 THEN
      RAISE EXCEPTION 'rating_rewind_blocked: player % has % later rated match(es); resolve manually', h.user_id, later
        USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.flex_players
       SET rating = h.rating_before, rating_deviation = h.rd_before
     WHERE season_id = h.season_id AND user_id = h.user_id;
    restored := restored + 1;
  END LOOP;
  DELETE FROM public.flex_rating_history WHERE match_id = _match_id;

  -- 1b. Players of this match with NO remaining rating history in the season
  -- have no rated result left at all, so their rating is by definition the
  -- starting rating (1500 / RD 350). Covers voids done before this function
  -- existed, which deleted the history rows but left the rating moved.
  UPDATE public.flex_players p
     SET rating = 1500, rating_deviation = 350
   WHERE p.season_id = m.season_id
     AND p.id IN (m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id)
     AND NOT EXISTS (SELECT 1 FROM public.flex_rating_history x
                      WHERE x.season_id = p.season_id AND x.user_id = p.user_id)
     AND (p.rating <> 1500 OR p.rating_deviation <> 350);
  GET DIAGNOSTICS later = ROW_COUNT;
  restored := restored + later;
  PERFORM set_config('ilwir.flex_rating_apply', 'off', true);

  -- 2. standings rebuild for the season
  SELECT l.sport INTO league_sport
    FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
   WHERE s.id = m.season_id;
  SELECT * INTO sport_row FROM public.flex_sport_config WHERE sport = league_sport;
  IF FOUND THEN
    win_pts   := COALESCE((sport_row.scoring->'kotam'->>'win')::numeric, 3);
    loss_pts  := COALESCE((sport_row.scoring->'kotam'->>'loss')::numeric, 1);
    set_bonus := COALESCE((sport_row.scoring->'kotam'->>'set_bonus')::numeric, 1);
  END IF;

  DELETE FROM public.flex_standings WHERE season_id = m.season_id;

  WITH res AS (
    SELECT mm.id, mm.cross_division, r.winner_side, r.sets,
           pa.user_id ua, pa.division_id da, pb.user_id ub, pb.division_id db,
           (SELECT count(*) FROM jsonb_array_elements(COALESCE(r.sets,'[]')) s
              WHERE COALESCE((s->>'a')::int,0) > COALESCE((s->>'b')::int,0)) a_sets,
           (SELECT count(*) FROM jsonb_array_elements(COALESCE(r.sets,'[]')) s
              WHERE COALESCE((s->>'b')::int,0) > COALESCE((s->>'a')::int,0)) b_sets,
           (SELECT COALESCE(sum(COALESCE((s->>'a')::int,0)),0) FROM jsonb_array_elements(COALESCE(r.sets,'[]')) s) a_games,
           (SELECT COALESCE(sum(COALESCE((s->>'b')::int,0)),0) FROM jsonb_array_elements(COALESCE(r.sets,'[]')) s) b_games,
           r.confirmed_at
      FROM public.flex_matches mm
      JOIN public.flex_match_results r ON r.match_id = mm.id
      JOIN public.flex_players pa ON pa.id = mm.side_a_player_id
      JOIN public.flex_players pb ON pb.id = mm.side_b_player_id
     WHERE mm.season_id = m.season_id
       AND mm.status IS DISTINCT FROM 'void'
       AND r.status IN ('confirmed','auto_confirmed')
  ), sides AS (
    SELECT ua uid, da div, (winner_side='a')::int won, (winner_side<>'a')::int lost,
           (CASE WHEN winner_side='a' THEN win_pts ELSE loss_pts END + set_bonus*a_sets)
             / CASE WHEN cross_division THEN 2.0 ELSE 1 END pts,
           a_sets sf, b_sets sa, a_games gf, b_games ga, confirmed_at
      FROM res
    UNION ALL
    SELECT ub, db, (winner_side='b')::int, (winner_side<>'b')::int,
           (CASE WHEN winner_side='b' THEN win_pts ELSE loss_pts END + set_bonus*b_sets)
             / CASE WHEN cross_division THEN 2.0 ELSE 1 END,
           b_sets, a_sets, b_games, a_games, confirmed_at
      FROM res
  )
  INSERT INTO public.flex_standings (season_id, division_id, user_id, played, won, lost,
                                     league_points, sets_for, sets_against, games_for, games_against, last_played_at)
  SELECT m.season_id, (array_agg(div))[1], uid, count(*), sum(won), sum(lost),
         sum(pts), sum(sf), sum(sa), sum(gf), sum(ga), max(confirmed_at)
    FROM sides GROUP BY uid;

  -- 3. Honours XP for this match's result(s)
  WITH gone AS (
    DELETE FROM public.xp_events x
     USING public.flex_match_results r
     WHERE r.match_id = _match_id
       AND x.reason::text = 'flex_honours'
       AND x.ref_type = 'flex_match_result'
       AND x.ref_id = r.id
    RETURNING 1
  ) SELECT count(*) INTO xp_gone FROM gone;

  RETURN jsonb_build_object('ok', true, 'ratings_restored', restored, 'honours_removed', xp_gone);
END $$;

REVOKE ALL ON FUNCTION public.flex_void_match_effects(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.flex_void_match_effects(uuid) TO service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- D-043: any signed-in user could read any match result (USING true).
-- Results are readable by season members, the league organizer and admins —
-- the same scope as flex_matches.
-- ─────────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "flex_match_results readable by signed in" ON public.flex_match_results;
DROP POLICY IF EXISTS "flex_match_results readable in season" ON public.flex_match_results;
CREATE POLICY "flex_match_results readable in season"
  ON public.flex_match_results FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.flex_matches mm
        JOIN public.league_seasons s ON s.id = mm.season_id
        JOIN public.leagues l ON l.id = s.league_id
       WHERE mm.id = flex_match_results.match_id
         AND (
           public.is_flex_season_member(mm.season_id, auth.uid())
           OR l.organizer_id = auth.uid()
           OR public.has_role(auth.uid(), 'admin'::app_role)
           OR public.has_role(auth.uid(), 'super_admin'::app_role)
         )
    )
  );

COMMIT;
