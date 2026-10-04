-- ============================================================================
-- 015 T073 — Team standings count only signed-off sheets (FR-H02).
-- ============================================================================
-- STATUS: AUTHORED, NOT APPLIED. Production application is owner-gated.
--
-- Gap (proven by reading the trigger, never against production):
-- recompute_league_standings (20260618005400) counts every fixture with
-- status='played'. enterResult stamps status='played' the moment the
-- ORGANIZER types a score, while sheet_status falls back to 'draft' — so an
-- organizer-only result with zero captain signatures counts in the table.
-- The both-captain ceremony (confirm_league_match_sheet /
-- dispute_league_match_sheet, 20260831070000) is then decoration.
--
-- After this migration a played fixture counts only when its sheet is
-- signed off: COALESCE(sheet_status,'confirmed')='confirmed'.
--   * Legacy rows (sheet_status NULL, pre-sheet era) keep counting — history
--     is not silently rewritten.
--   * draft / pending_confirm / disputed played fixtures do NOT count until
--     both captains sign (or staff recovery confirms through the audited
--     auto-confirm path).
--   * void fixtures never counted before and still don't (status <> 'played').
--
-- The trigger trg_league_fixture_recompute is untouched and keeps firing on
-- every fixture insert/update/delete; only the counted set changes. The
-- function is CREATE OR REPLACE, so re-apply is idempotent.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.recompute_league_standings(_season_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  cfg jsonb;
  win_pts int;
  draw_pts int;
  loss_pts int;
BEGIN
  SELECT l.sport_config INTO cfg
  FROM public.league_seasons s
  JOIN public.leagues l ON l.id = s.league_id
  WHERE s.id = _season_id;

  win_pts  := COALESCE((cfg->>'win_pts')::int, 3);
  draw_pts := COALESCE((cfg->>'draw_pts')::int, 1);
  loss_pts := COALESCE((cfg->>'loss_pts')::int, 0);

  DELETE FROM public.league_standings WHERE season_id = _season_id;

  INSERT INTO public.league_standings (season_id, team_id, played, won, drawn, lost, goals_for, goals_against, points, updated_at)
  SELECT
    _season_id,
    t.id,
    COUNT(f.*) FILTER (WHERE f.status='played' AND COALESCE(f.sheet_status,'confirmed')='confirmed'),
    COUNT(f.*) FILTER (WHERE f.status='played' AND COALESCE(f.sheet_status,'confirmed')='confirmed' AND (
      (f.home_team_id=t.id AND f.home_score > f.away_score) OR
      (f.away_team_id=t.id AND f.away_score > f.home_score))),
    COUNT(f.*) FILTER (WHERE f.status='played' AND COALESCE(f.sheet_status,'confirmed')='confirmed' AND f.home_score = f.away_score AND (f.home_team_id=t.id OR f.away_team_id=t.id)),
    COUNT(f.*) FILTER (WHERE f.status='played' AND COALESCE(f.sheet_status,'confirmed')='confirmed' AND (
      (f.home_team_id=t.id AND f.home_score < f.away_score) OR
      (f.away_team_id=t.id AND f.away_score < f.home_score))),
    COALESCE(SUM(CASE WHEN f.status='played' AND COALESCE(f.sheet_status,'confirmed')='confirmed' AND f.home_team_id=t.id THEN f.home_score
                      WHEN f.status='played' AND COALESCE(f.sheet_status,'confirmed')='confirmed' AND f.away_team_id=t.id THEN f.away_score ELSE 0 END),0),
    COALESCE(SUM(CASE WHEN f.status='played' AND COALESCE(f.sheet_status,'confirmed')='confirmed' AND f.home_team_id=t.id THEN f.away_score
                      WHEN f.status='played' AND COALESCE(f.sheet_status,'confirmed')='confirmed' AND f.away_team_id=t.id THEN f.home_score ELSE 0 END),0),
    COALESCE(SUM(CASE
      WHEN f.status<>'played' THEN 0
      WHEN COALESCE(f.sheet_status,'confirmed')<>'confirmed' THEN 0
      WHEN f.home_team_id=t.id AND f.home_score > f.away_score THEN win_pts
      WHEN f.away_team_id=t.id AND f.away_score > f.home_score THEN win_pts
      WHEN f.home_score = f.away_score AND (f.home_team_id=t.id OR f.away_team_id=t.id) THEN draw_pts
      WHEN (f.home_team_id=t.id AND f.home_score < f.away_score) OR
           (f.away_team_id=t.id AND f.away_score < f.home_score) THEN loss_pts
      ELSE 0 END),0),
    now()
  FROM public.league_teams t
  LEFT JOIN public.league_fixtures f
    ON f.season_id = _season_id AND (f.home_team_id = t.id OR f.away_team_id = t.id)
  WHERE t.season_id = _season_id AND t.status='confirmed'
  GROUP BY t.id;
END;
$$;

-- T094 (privilege invariant + security.md P2): the season-wide recompute is a
-- staff/system action. It is fired by the SECURITY DEFINER trigger
-- `trg_league_fixture_recompute`, and the app never calls it from the client
-- (`league-fixture-regeneration.test.ts` asserts no `rpc("recompute_league_standings"`).
-- Leaving EXECUTE on `authenticated` let any signed-in user trigger a
-- season-wide recompute in a loop. service_role only.
REVOKE ALL ON FUNCTION public.recompute_league_standings(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_league_standings(uuid) TO service_role;

COMMIT;
