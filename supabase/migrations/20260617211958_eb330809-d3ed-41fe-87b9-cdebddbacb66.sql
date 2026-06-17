
-- ============================================================================
-- STEP 19 — LEAGUES CORE (additive)
-- ============================================================================

-- Enums
DO $$ BEGIN
  CREATE TYPE public.league_status AS ENUM ('draft','open','active','completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.league_season_status AS ENUM ('draft','open','active','completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.league_team_status AS ENUM ('pending_payment','confirmed','withdrawn');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.league_fixture_status AS ENUM ('scheduled','played','postponed','void');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 1) leagues
-- ---------------------------------------------------------------------------
CREATE TABLE public.leagues (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  slug          text NOT NULL UNIQUE,
  sport         text NOT NULL,
  city          text,
  region        text,
  description   text,
  logo_url      text,
  organizer_id  uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  club_id       uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  status        public.league_status NOT NULL DEFAULT 'draft',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_leagues_sport_city ON public.leagues(sport, city);
CREATE INDEX idx_leagues_organizer  ON public.leagues(organizer_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.leagues TO authenticated;
GRANT ALL ON public.leagues TO service_role;
ALTER TABLE public.leagues ENABLE ROW LEVEL SECURITY;

CREATE POLICY "leagues readable by signed in"
  ON public.leagues FOR SELECT TO authenticated USING (true);
CREATE POLICY "leagues organizer insert"
  ON public.leagues FOR INSERT TO authenticated
  WITH CHECK (organizer_id = auth.uid());
CREATE POLICY "leagues organizer or admin update"
  ON public.leagues FOR UPDATE TO authenticated
  USING (organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'))
  WITH CHECK (organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "leagues organizer or admin delete"
  ON public.leagues FOR DELETE TO authenticated
  USING (organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

-- ---------------------------------------------------------------------------
-- 2) league_seasons
-- ---------------------------------------------------------------------------
CREATE TABLE public.league_seasons (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id       uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  name            text NOT NULL,
  starts_at       timestamptz,
  ends_at         timestamptz,
  entry_fee_cents integer NOT NULL DEFAULT 0,
  currency        text NOT NULL DEFAULT 'MYR',
  max_teams       integer NOT NULL DEFAULT 8,
  status          public.league_season_status NOT NULL DEFAULT 'draft',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_league_seasons_league ON public.league_seasons(league_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_seasons TO authenticated;
GRANT ALL ON public.league_seasons TO service_role;
ALTER TABLE public.league_seasons ENABLE ROW LEVEL SECURITY;

CREATE POLICY "seasons readable by signed in"
  ON public.league_seasons FOR SELECT TO authenticated USING (true);
CREATE POLICY "seasons organizer manages"
  ON public.league_seasons FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.leagues l WHERE l.id = league_id
    AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.leagues l WHERE l.id = league_id
    AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'))));

-- ---------------------------------------------------------------------------
-- 3) league_teams  (with captain INSERT/UPDATE RLS — Step 18 fix baked in)
-- ---------------------------------------------------------------------------
CREATE TABLE public.league_teams (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id             uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  name                  text NOT NULL,
  club_id               uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  captain_user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status                public.league_team_status NOT NULL DEFAULT 'pending_payment',
  discount_pct          integer NOT NULL DEFAULT 0,
  discount_source_tier  text,
  approved_by           uuid REFERENCES auth.users(id),
  approved_at           timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (season_id, captain_user_id)
);
CREATE INDEX idx_league_teams_season ON public.league_teams(season_id);
CREATE INDEX idx_league_teams_captain ON public.league_teams(captain_user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_teams TO authenticated;
GRANT ALL ON public.league_teams TO service_role;
ALTER TABLE public.league_teams ENABLE ROW LEVEL SECURITY;

CREATE POLICY "league_teams readable by signed in"
  ON public.league_teams FOR SELECT TO authenticated USING (true);
CREATE POLICY "league_teams captain insert"
  ON public.league_teams FOR INSERT TO authenticated
  WITH CHECK (captain_user_id = auth.uid());
CREATE POLICY "league_teams captain update own pending"
  ON public.league_teams FOR UPDATE TO authenticated
  USING (captain_user_id = auth.uid())
  WITH CHECK (captain_user_id = auth.uid());
CREATE POLICY "league_teams organizer manages"
  ON public.league_teams FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = season_id
      AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = season_id
      AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'))
  ));

-- ---------------------------------------------------------------------------
-- 4) league_fixtures
-- ---------------------------------------------------------------------------
CREATE TABLE public.league_fixtures (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id     uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  round         integer NOT NULL DEFAULT 1,
  home_team_id  uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
  away_team_id  uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
  session_id    uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
  scheduled_at  timestamptz,
  home_score    integer,
  away_score    integer,
  status        public.league_fixture_status NOT NULL DEFAULT 'scheduled',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_league_fixtures_season ON public.league_fixtures(season_id, round);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_fixtures TO authenticated;
GRANT ALL ON public.league_fixtures TO service_role;
ALTER TABLE public.league_fixtures ENABLE ROW LEVEL SECURITY;

CREATE POLICY "fixtures readable by signed in"
  ON public.league_fixtures FOR SELECT TO authenticated USING (true);
CREATE POLICY "fixtures organizer manages"
  ON public.league_fixtures FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = season_id
      AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = season_id
      AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'))
  ));

-- ---------------------------------------------------------------------------
-- 5) league_standings (trigger-maintained)
-- ---------------------------------------------------------------------------
CREATE TABLE public.league_standings (
  season_id      uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  team_id        uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
  played         integer NOT NULL DEFAULT 0,
  won            integer NOT NULL DEFAULT 0,
  drawn          integer NOT NULL DEFAULT 0,
  lost           integer NOT NULL DEFAULT 0,
  goals_for      integer NOT NULL DEFAULT 0,
  goals_against  integer NOT NULL DEFAULT 0,
  points         integer NOT NULL DEFAULT 0,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (season_id, team_id)
);

GRANT SELECT ON public.league_standings TO authenticated;
GRANT ALL ON public.league_standings TO service_role;
ALTER TABLE public.league_standings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "standings readable by signed in"
  ON public.league_standings FOR SELECT TO authenticated USING (true);
-- writes via SECURITY DEFINER trigger only; no INSERT/UPDATE policy for authenticated

-- Standings recomputation trigger
CREATE OR REPLACE FUNCTION public.league_fixture_recompute_standings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_season uuid := COALESCE(NEW.season_id, OLD.season_id);
BEGIN
  DELETE FROM public.league_standings WHERE season_id = v_season;

  INSERT INTO public.league_standings
    (season_id, team_id, played, won, drawn, lost, goals_for, goals_against, points, updated_at)
  SELECT
    v_season,
    t.id,
    COUNT(f.*) FILTER (WHERE f.status = 'played'),
    COUNT(f.*) FILTER (WHERE f.status = 'played' AND (
      (f.home_team_id = t.id AND f.home_score > f.away_score) OR
      (f.away_team_id = t.id AND f.away_score > f.home_score))),
    COUNT(f.*) FILTER (WHERE f.status = 'played' AND f.home_score = f.away_score
      AND (f.home_team_id = t.id OR f.away_team_id = t.id)),
    COUNT(f.*) FILTER (WHERE f.status = 'played' AND (
      (f.home_team_id = t.id AND f.home_score < f.away_score) OR
      (f.away_team_id = t.id AND f.away_score < f.home_score))),
    COALESCE(SUM(CASE WHEN f.status='played' AND f.home_team_id = t.id THEN f.home_score
                      WHEN f.status='played' AND f.away_team_id = t.id THEN f.away_score
                      ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN f.status='played' AND f.home_team_id = t.id THEN f.away_score
                      WHEN f.status='played' AND f.away_team_id = t.id THEN f.home_score
                      ELSE 0 END), 0),
    (COUNT(f.*) FILTER (WHERE f.status='played' AND (
      (f.home_team_id = t.id AND f.home_score > f.away_score) OR
      (f.away_team_id = t.id AND f.away_score > f.home_score))) * 3)
    + COUNT(f.*) FILTER (WHERE f.status='played' AND f.home_score = f.away_score
      AND (f.home_team_id = t.id OR f.away_team_id = t.id)),
    now()
  FROM public.league_teams t
  LEFT JOIN public.league_fixtures f
    ON f.season_id = v_season
   AND (f.home_team_id = t.id OR f.away_team_id = t.id)
  WHERE t.season_id = v_season
  GROUP BY t.id;

  RETURN NULL;
END $$;

REVOKE EXECUTE ON FUNCTION public.league_fixture_recompute_standings() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_league_fixture_standings
  AFTER INSERT OR UPDATE OR DELETE ON public.league_fixtures
  FOR EACH ROW EXECUTE FUNCTION public.league_fixture_recompute_standings();

-- updated_at triggers (reuse existing touch_updated_at)
CREATE TRIGGER trg_leagues_touch          BEFORE UPDATE ON public.leagues          FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_league_seasons_touch   BEFORE UPDATE ON public.league_seasons   FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_league_teams_touch     BEFORE UPDATE ON public.league_teams     FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_league_fixtures_touch  BEFORE UPDATE ON public.league_fixtures  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 6) Discount stamp columns on existing tournament_registrations (additive)
-- ---------------------------------------------------------------------------
ALTER TABLE public.tournament_registrations
  ADD COLUMN IF NOT EXISTS discount_pct         integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_source_tier text;
