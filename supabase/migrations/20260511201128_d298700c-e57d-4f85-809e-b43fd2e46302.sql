ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS game_template text,
  ADD COLUMN IF NOT EXISTS min_games_per_team integer,
  ADD COLUMN IF NOT EXISTS include_host boolean NOT NULL DEFAULT true;

ALTER TABLE public.sessions
  ADD CONSTRAINT sessions_game_template_chk
  CHECK (game_template IS NULL OR game_template IN ('casual','king_stay','league','mini_playoff'));

ALTER TABLE public.sessions
  ADD CONSTRAINT sessions_min_games_chk
  CHECK (min_games_per_team IS NULL OR (min_games_per_team >= 1 AND min_games_per_team <= 50));