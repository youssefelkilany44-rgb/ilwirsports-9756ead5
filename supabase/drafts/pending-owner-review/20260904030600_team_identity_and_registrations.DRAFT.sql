-- Migration N8: Team Identity & Season Registration Separation
-- Tasks: 004/T090
-- PURPOSE:  Team identity split from season registration (N8).
-- SCHEMA NOTE: the seasons table is public.league_seasons (created in
--   20260617211958). An earlier revision of this file referenced a bare
--   public.seasons, which does not exist and would have failed with 42P01.
-- ROLLBACK: DROP TABLE IF EXISTS public.team_season_registrations; DROP TABLE IF EXISTS public.teams;
-- VERIFY:   SELECT to_regclass('public.teams'), to_regclass('public.team_season_registrations');

CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  crest_url TEXT NULL,
  location TEXT NULL,
  club_id UUID NULL REFERENCES public.clubs(id) ON DELETE SET NULL,
  captain_user_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  manager_user_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_teams_club ON public.teams (club_id);

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read teams" ON public.teams;
CREATE POLICY "Public read teams"
  ON public.teams FOR SELECT
  USING (true);

CREATE TABLE IF NOT EXISTS public.team_season_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  season_id UUID NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'registered',
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_team_season UNIQUE (team_id, season_id)
);

CREATE INDEX IF NOT EXISTS idx_team_season_reg_season ON public.team_season_registrations (season_id);

ALTER TABLE public.team_season_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read team season registrations" ON public.team_season_registrations;
CREATE POLICY "Public read team season registrations"
  ON public.team_season_registrations FOR SELECT
  USING (true);
