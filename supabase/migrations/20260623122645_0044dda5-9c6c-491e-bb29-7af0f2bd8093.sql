-- 1. Table
CREATE TABLE public.league_season_celebrations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id       uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  league_id       uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  team_id         uuid REFERENCES public.league_teams(id) ON DELETE SET NULL,
  kind            text NOT NULL CHECK (kind IN ('season_complete','champion','promotion')),
  payload         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX league_season_celebrations_unique
  ON public.league_season_celebrations (season_id, user_id, kind);
CREATE INDEX league_season_celebrations_user_idx
  ON public.league_season_celebrations (user_id, created_at DESC);

-- 2. Grants
GRANT SELECT ON public.league_season_celebrations TO authenticated;
GRANT ALL    ON public.league_season_celebrations TO service_role;

-- 3. RLS
ALTER TABLE public.league_season_celebrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own celebrations"
  ON public.league_season_celebrations
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- 4. Emission trigger
CREATE OR REPLACE FUNCTION public.emit_league_season_celebrations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'completed' AND (OLD.status IS DISTINCT FROM 'completed') THEN
    -- season_complete: every roster member of every team in the season
    INSERT INTO public.league_season_celebrations
      (season_id, league_id, user_id, team_id, kind, payload)
    SELECT
      NEW.id,
      NEW.league_id,
      lm.user_id,
      lt.id,
      'season_complete',
      jsonb_build_object(
        'team_name', lt.name,
        'rank', s.rank,
        'points', COALESCE(s.points, 0)
      )
    FROM public.league_teams lt
    LEFT JOIN LATERAL (
      SELECT user_id
      FROM jsonb_array_elements_text(COALESCE(lt.roster_user_ids, '[]'::jsonb)) AS user_id
    ) lm ON true
    LEFT JOIN LATERAL (
      SELECT points,
             ROW_NUMBER() OVER (
               ORDER BY points DESC,
                        (goals_for - goals_against) DESC,
                        goals_for DESC
             ) AS rank
      FROM public.league_standings
      WHERE season_id = NEW.id
    ) s ON s.points IS NOT NULL
    WHERE lt.season_id = NEW.id
      AND lm.user_id IS NOT NULL
    ON CONFLICT (season_id, user_id, kind) DO NOTHING;

    -- champion: roster of rank-1 team only
    INSERT INTO public.league_season_celebrations
      (season_id, league_id, user_id, team_id, kind, payload)
    SELECT
      NEW.id,
      NEW.league_id,
      lm.user_id,
      lt.id,
      'champion',
      jsonb_build_object(
        'team_name', lt.name,
        'points', s.points
      )
    FROM (
      SELECT team_id, points,
             ROW_NUMBER() OVER (
               ORDER BY points DESC,
                        (goals_for - goals_against) DESC,
                        goals_for DESC
             ) AS rank
      FROM public.league_standings
      WHERE season_id = NEW.id
    ) s
    JOIN public.league_teams lt ON lt.id = s.team_id
    LEFT JOIN LATERAL (
      SELECT user_id
      FROM jsonb_array_elements_text(COALESCE(lt.roster_user_ids, '[]'::jsonb)) AS user_id
    ) lm ON true
    WHERE s.rank = 1 AND lm.user_id IS NOT NULL
    ON CONFLICT (season_id, user_id, kind) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_emit_league_season_celebrations ON public.league_seasons;
CREATE TRIGGER trg_emit_league_season_celebrations
  AFTER UPDATE OF status ON public.league_seasons
  FOR EACH ROW
  EXECUTE FUNCTION public.emit_league_season_celebrations();