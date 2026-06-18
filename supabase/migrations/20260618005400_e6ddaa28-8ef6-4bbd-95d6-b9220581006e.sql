
-- Step 19 Batch 2: sport_config, code_of_conduct, payment fields, standings trigger.

ALTER TABLE public.leagues
  ADD COLUMN IF NOT EXISTS sport_config jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.league_seasons
  ADD COLUMN IF NOT EXISTS code_of_conduct_md text;

ALTER TABLE public.league_teams
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS payment_ref text,
  ADD COLUMN IF NOT EXISTS amount_cents integer NOT NULL DEFAULT 0;

-- Backfill default sport_config per sport.
UPDATE public.leagues SET sport_config = jsonb_build_object(
  'scoring', CASE
    WHEN sport IN ('futsal','football','soccer') THEN 'goals'
    WHEN sport = 'basketball' THEN 'points'
    WHEN sport = 'volleyball' THEN 'sets'
    ELSE 'goals' END,
  'win_pts', CASE WHEN sport = 'basketball' THEN 2 ELSE 3 END,
  'draw_pts', CASE WHEN sport = 'basketball' THEN 1 ELSE 1 END,
  'loss_pts', 0
) WHERE sport_config = '{}'::jsonb OR sport_config IS NULL;

-- Standings recompute function: scans all played fixtures in a season, rebuilds standings.
CREATE OR REPLACE FUNCTION public.recompute_league_standings(_season_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
    COUNT(f.*) FILTER (WHERE f.status='played'),
    COUNT(f.*) FILTER (WHERE f.status='played' AND (
      (f.home_team_id=t.id AND f.home_score > f.away_score) OR
      (f.away_team_id=t.id AND f.away_score > f.home_score))),
    COUNT(f.*) FILTER (WHERE f.status='played' AND f.home_score = f.away_score AND (f.home_team_id=t.id OR f.away_team_id=t.id)),
    COUNT(f.*) FILTER (WHERE f.status='played' AND (
      (f.home_team_id=t.id AND f.home_score < f.away_score) OR
      (f.away_team_id=t.id AND f.away_score < f.home_score))),
    COALESCE(SUM(CASE WHEN f.status='played' AND f.home_team_id=t.id THEN f.home_score
                      WHEN f.status='played' AND f.away_team_id=t.id THEN f.away_score ELSE 0 END),0),
    COALESCE(SUM(CASE WHEN f.status='played' AND f.home_team_id=t.id THEN f.away_score
                      WHEN f.status='played' AND f.away_team_id=t.id THEN f.home_score ELSE 0 END),0),
    COALESCE(SUM(CASE
      WHEN f.status<>'played' THEN 0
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

GRANT EXECUTE ON FUNCTION public.recompute_league_standings(uuid) TO authenticated, service_role;

-- Trigger: any fixture change → recompute that season's standings.
CREATE OR REPLACE FUNCTION public.trg_league_fixture_recompute()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.recompute_league_standings(COALESCE(NEW.season_id, OLD.season_id));
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS league_fixtures_recompute ON public.league_fixtures;
CREATE TRIGGER league_fixtures_recompute
AFTER INSERT OR UPDATE OR DELETE ON public.league_fixtures
FOR EACH ROW EXECUTE FUNCTION public.trg_league_fixture_recompute();
