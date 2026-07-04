ALTER TABLE public.league_teams
  ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS league_teams_season_featured_idx
  ON public.league_teams (season_id, featured);