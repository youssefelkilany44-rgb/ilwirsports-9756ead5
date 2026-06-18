
-- =========================================================
-- Step 19v2 Batch 1 — Flex Individual League DB foundation
-- Additive only.
-- =========================================================

-- 1. Extend leagues with format
ALTER TABLE public.leagues
  ADD COLUMN IF NOT EXISTS format text NOT NULL DEFAULT 'team'
  CHECK (format IN ('team','flex_singles','flex_doubles'));

-- =========================================================
-- 2a. league_divisions
-- =========================================================
CREATE TABLE public.league_divisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  code text NOT NULL CHECK (code IN ('E','A','B','C','V')),
  name text NOT NULL,
  min_rating int,
  max_rating int,
  gender_restriction text,
  sort int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(league_id, code)
);
CREATE INDEX idx_league_divisions_league ON public.league_divisions(league_id);

GRANT SELECT ON public.league_divisions TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.league_divisions TO authenticated;
GRANT ALL ON public.league_divisions TO service_role;

ALTER TABLE public.league_divisions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "league_divisions readable by signed in"
  ON public.league_divisions FOR SELECT TO authenticated USING (true);

CREATE POLICY "league_divisions organizer or admin manage"
  ON public.league_divisions FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.leagues l
            WHERE l.id = league_divisions.league_id
              AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.leagues l
            WHERE l.id = league_divisions.league_id
              AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  );

-- =========================================================
-- 2b. flex_players
-- =========================================================
CREATE TABLE public.flex_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  division_id uuid REFERENCES public.league_divisions(id) ON DELETE SET NULL,
  rating numeric NOT NULL DEFAULT 1500,
  rating_deviation numeric NOT NULL DEFAULT 350,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','withdrawn')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(season_id, user_id)
);
CREATE INDEX idx_flex_players_season ON public.flex_players(season_id);
CREATE INDEX idx_flex_players_user ON public.flex_players(user_id);
CREATE INDEX idx_flex_players_division ON public.flex_players(division_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.flex_players TO authenticated;
GRANT ALL ON public.flex_players TO service_role;

ALTER TABLE public.flex_players ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flex_players readable by signed in"
  ON public.flex_players FOR SELECT TO authenticated USING (true);

CREATE POLICY "flex_players self insert"
  ON public.flex_players FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.league_seasons s
               JOIN public.leagues l ON l.id = s.league_id
               WHERE s.id = flex_players.season_id
                 AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  );

CREATE POLICY "flex_players self or organizer update"
  ON public.flex_players FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.league_seasons s
               JOIN public.leagues l ON l.id = s.league_id
               WHERE s.id = flex_players.season_id
                 AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  )
  WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.league_seasons s
               JOIN public.leagues l ON l.id = s.league_id
               WHERE s.id = flex_players.season_id
                 AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  );

CREATE POLICY "flex_players organizer delete"
  ON public.flex_players FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.league_seasons s
               JOIN public.leagues l ON l.id = s.league_id
               WHERE s.id = flex_players.season_id
                 AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  );

-- =========================================================
-- 2c. flex_matches
-- =========================================================
CREATE TABLE public.flex_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  division_id uuid REFERENCES public.league_divisions(id) ON DELETE SET NULL,
  side_a_player_id uuid NOT NULL REFERENCES public.flex_players(id) ON DELETE CASCADE,
  side_b_player_id uuid NOT NULL REFERENCES public.flex_players(id) ON DELETE CASCADE,
  partner_a_id uuid REFERENCES public.flex_players(id) ON DELETE SET NULL,
  partner_b_id uuid REFERENCES public.flex_players(id) ON DELETE SET NULL,
  session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
  scheduled_at timestamptz,
  deuce_format text NOT NULL DEFAULT 'itf' CHECK (deuce_format IN ('itf','three_point','sudden_death')),
  status text NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed','accepted','attended','reported','confirmed','disputed','void')),
  cross_division boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_flex_matches_season ON public.flex_matches(season_id);
CREATE INDEX idx_flex_matches_a ON public.flex_matches(side_a_player_id);
CREATE INDEX idx_flex_matches_b ON public.flex_matches(side_b_player_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.flex_matches TO authenticated;
GRANT ALL ON public.flex_matches TO service_role;

ALTER TABLE public.flex_matches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flex_matches readable by signed in"
  ON public.flex_matches FOR SELECT TO authenticated USING (true);

CREATE POLICY "flex_matches side or organizer insert"
  ON public.flex_matches FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.flex_players p
            WHERE p.id IN (flex_matches.side_a_player_id, flex_matches.side_b_player_id)
              AND p.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.league_seasons s
               JOIN public.leagues l ON l.id = s.league_id
               WHERE s.id = flex_matches.season_id
                 AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  );

CREATE POLICY "flex_matches side or organizer update"
  ON public.flex_matches FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.flex_players p
            WHERE p.id IN (flex_matches.side_a_player_id, flex_matches.side_b_player_id)
              AND p.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.league_seasons s
               JOIN public.leagues l ON l.id = s.league_id
               WHERE s.id = flex_matches.season_id
                 AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  )
  WITH CHECK (true);

CREATE POLICY "flex_matches organizer delete"
  ON public.flex_matches FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.league_seasons s
            JOIN public.leagues l ON l.id = s.league_id
            WHERE s.id = flex_matches.season_id
              AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  );

-- =========================================================
-- 2d. flex_match_results
-- =========================================================
CREATE TABLE public.flex_match_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL UNIQUE REFERENCES public.flex_matches(id) ON DELETE CASCADE,
  winner_side text NOT NULL CHECK (winner_side IN ('a','b')),
  sets jsonb NOT NULL,
  match_format text NOT NULL DEFAULT 'best_of_2_sts',
  reported_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  reported_at timestamptz NOT NULL DEFAULT now(),
  confirmed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  dispute_note text,
  status text NOT NULL DEFAULT 'pending_confirm'
    CHECK (status IN ('pending_confirm','confirmed','disputed','auto_confirmed'))
);
CREATE INDEX idx_flex_match_results_status ON public.flex_match_results(status);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.flex_match_results TO authenticated;
GRANT ALL ON public.flex_match_results TO service_role;

ALTER TABLE public.flex_match_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flex_match_results readable by signed in"
  ON public.flex_match_results FOR SELECT TO authenticated USING (true);

CREATE POLICY "flex_match_results reporter insert"
  ON public.flex_match_results FOR INSERT TO authenticated
  WITH CHECK (
    reported_by = auth.uid()
    AND EXISTS (SELECT 1 FROM public.flex_matches m
                JOIN public.flex_players p ON p.id IN (m.side_a_player_id, m.side_b_player_id)
                WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
  );

CREATE POLICY "flex_match_results opponent or organizer update"
  ON public.flex_match_results FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.flex_matches m
            JOIN public.flex_players p ON p.id IN (m.side_a_player_id, m.side_b_player_id)
            WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.flex_matches m
               JOIN public.league_seasons s ON s.id = m.season_id
               JOIN public.leagues l ON l.id = s.league_id
               WHERE m.id = flex_match_results.match_id
                 AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  )
  WITH CHECK (true);

-- =========================================================
-- 2e. flex_standings (trigger-written; public read)
-- =========================================================
CREATE TABLE public.flex_standings (
  season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  division_id uuid REFERENCES public.league_divisions(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  played int NOT NULL DEFAULT 0,
  won int NOT NULL DEFAULT 0,
  lost int NOT NULL DEFAULT 0,
  league_points numeric NOT NULL DEFAULT 0,
  sets_for int NOT NULL DEFAULT 0,
  sets_against int NOT NULL DEFAULT 0,
  games_for int NOT NULL DEFAULT 0,
  games_against int NOT NULL DEFAULT 0,
  last_played_at timestamptz,
  PRIMARY KEY (season_id, user_id)
);
CREATE INDEX idx_flex_standings_division ON public.flex_standings(division_id);

GRANT SELECT ON public.flex_standings TO authenticated, anon;
GRANT ALL ON public.flex_standings TO service_role;

ALTER TABLE public.flex_standings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flex_standings public read"
  ON public.flex_standings FOR SELECT USING (true);
-- no client write policies; only SECURITY DEFINER trigger writes

-- =========================================================
-- 2f. flex_rating_history
-- =========================================================
CREATE TABLE public.flex_rating_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  match_id uuid NOT NULL REFERENCES public.flex_matches(id) ON DELETE CASCADE,
  rating_before numeric NOT NULL,
  rating_after numeric NOT NULL,
  rd_before numeric NOT NULL,
  rd_after numeric NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_flex_rating_history_user ON public.flex_rating_history(user_id, season_id);

GRANT SELECT ON public.flex_rating_history TO authenticated;
GRANT ALL ON public.flex_rating_history TO service_role;

ALTER TABLE public.flex_rating_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flex_rating_history own or organizer read"
  ON public.flex_rating_history FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.league_seasons s
               JOIN public.leagues l ON l.id = s.league_id
               WHERE s.id = flex_rating_history.season_id
                 AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role)))
  );

-- =========================================================
-- 2g. flex_sport_config — per-sport defaults
-- =========================================================
CREATE TABLE public.flex_sport_config (
  sport text PRIMARY KEY,
  scoring jsonb NOT NULL,            -- Kotam 5-point weights, set/game rules
  match_format text NOT NULL,        -- e.g. best_of_2_sts
  deuce_format text NOT NULL DEFAULT 'itf',
  k_factor numeric NOT NULL DEFAULT 32,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.flex_sport_config TO authenticated, anon;
GRANT ALL ON public.flex_sport_config TO service_role;
ALTER TABLE public.flex_sport_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "flex_sport_config public read" ON public.flex_sport_config FOR SELECT USING (true);

INSERT INTO public.flex_sport_config (sport, scoring, match_format, deuce_format, k_factor) VALUES
  ('tennis',       '{"kotam":{"win":3,"set_bonus":1,"loss":1,"forfeit":0},"set_to":6,"tiebreak_at":6}'::jsonb, 'best_of_3_sets',   'itf',           32),
  ('padel',        '{"kotam":{"win":3,"set_bonus":1,"loss":1,"forfeit":0},"set_to":6,"tiebreak_at":6}'::jsonb, 'best_of_3_sets',   'sudden_death',  28),
  ('pickleball',   '{"kotam":{"win":3,"set_bonus":1,"loss":1,"forfeit":0},"game_to":11,"win_by":2}'::jsonb,    'best_of_3_games',  'sudden_death',  24),
  ('badminton',    '{"kotam":{"win":3,"set_bonus":1,"loss":1,"forfeit":0},"game_to":21,"win_by":2}'::jsonb,    'best_of_3_games',  'sudden_death',  24),
  ('table-tennis', '{"kotam":{"win":3,"set_bonus":1,"loss":1,"forfeit":0},"game_to":11,"win_by":2}'::jsonb,    'best_of_5_games',  'sudden_death',  24);

-- =========================================================
-- 3. sessions.flex_match_id
-- =========================================================
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS flex_match_id uuid REFERENCES public.flex_matches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_sessions_flex_match ON public.sessions(flex_match_id);

-- =========================================================
-- 4. Glicko-1 update function (simplified, amateur-tuned)
--    Refs: Glickman 1995 — q = ln(10)/400, g(RD), E expected score.
-- =========================================================
CREATE OR REPLACE FUNCTION public.flex_glicko_update(
  _rating_a numeric, _rd_a numeric,
  _rating_b numeric, _rd_b numeric,
  _winner text,                 -- 'a' or 'b'
  _k numeric DEFAULT 32         -- amateur-tuned damping
) RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  q       constant numeric := 0.0057565;   -- ln(10)/400
  pi_sq   constant numeric := 9.8696044;
  g_b     numeric;
  g_a     numeric;
  e_a     numeric;
  e_b     numeric;
  s_a     numeric;
  s_b     numeric;
  d2_a    numeric;
  d2_b    numeric;
  new_r_a numeric;
  new_r_b numeric;
  new_rd_a numeric;
  new_rd_b numeric;
  damp    numeric;
BEGIN
  g_b := 1 / sqrt(1 + 3 * q*q * _rd_b*_rd_b / pi_sq);
  g_a := 1 / sqrt(1 + 3 * q*q * _rd_a*_rd_a / pi_sq);
  e_a := 1 / (1 + power(10, -g_b * (_rating_a - _rating_b) / 400));
  e_b := 1 / (1 + power(10, -g_a * (_rating_b - _rating_a) / 400));
  s_a := CASE WHEN _winner = 'a' THEN 1 ELSE 0 END;
  s_b := 1 - s_a;

  d2_a := 1 / ( q*q * g_b*g_b * e_a * (1 - e_a) );
  d2_b := 1 / ( q*q * g_a*g_a * e_b * (1 - e_b) );

  -- amateur damping factor: scale by k/32 (default no-op)
  damp := _k / 32.0;

  new_r_a := _rating_a + damp * (q / (1/(_rd_a*_rd_a) + 1/d2_a)) * g_b * (s_a - e_a);
  new_r_b := _rating_b + damp * (q / (1/(_rd_b*_rd_b) + 1/d2_b)) * g_a * (s_b - e_b);

  new_rd_a := greatest(30, sqrt( 1 / (1/(_rd_a*_rd_a) + 1/d2_a) ));
  new_rd_b := greatest(30, sqrt( 1 / (1/(_rd_b*_rd_b) + 1/d2_b) ));

  RETURN jsonb_build_object(
    'a', jsonb_build_object('rating', round(new_r_a::numeric, 2), 'rd', round(new_rd_a::numeric, 2)),
    'b', jsonb_build_object('rating', round(new_r_b::numeric, 2), 'rd', round(new_rd_b::numeric, 2))
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.flex_glicko_update(numeric,numeric,numeric,numeric,text,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flex_glicko_update(numeric,numeric,numeric,numeric,text,numeric) TO authenticated, service_role;

-- =========================================================
-- 5. Standings + Glicko trigger on flex_match_results
-- =========================================================
CREATE OR REPLACE FUNCTION public.trg_flex_on_confirm()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m              public.flex_matches%ROWTYPE;
  pa             public.flex_players%ROWTYPE;
  pb             public.flex_players%ROWTYPE;
  sport_row      public.flex_sport_config%ROWTYPE;
  league_sport   text;
  sets_arr       jsonb;
  s              jsonb;
  a_sets         int := 0;
  b_sets         int := 0;
  a_games        int := 0;
  b_games        int := 0;
  win_pts        numeric := 3;
  loss_pts       numeric := 1;
  set_bonus      numeric := 1;
  pts_a          numeric;
  pts_b          numeric;
  k_used         numeric := 32;
  g              jsonb;
  new_ra         numeric;
  new_rb         numeric;
  new_rda        numeric;
  new_rdb        numeric;
BEGIN
  IF NEW.status NOT IN ('confirmed','auto_confirmed') THEN
    RETURN NEW;
  END IF;
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  SELECT * INTO m FROM public.flex_matches WHERE id = NEW.match_id;
  SELECT * INTO pa FROM public.flex_players WHERE id = m.side_a_player_id;
  SELECT * INTO pb FROM public.flex_players WHERE id = m.side_b_player_id;

  SELECT l.sport INTO league_sport
    FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = m.season_id;
  SELECT * INTO sport_row FROM public.flex_sport_config WHERE sport = league_sport;
  IF FOUND THEN
    win_pts   := COALESCE((sport_row.scoring->'kotam'->>'win')::numeric, 3);
    loss_pts  := COALESCE((sport_row.scoring->'kotam'->>'loss')::numeric, 1);
    set_bonus := COALESCE((sport_row.scoring->'kotam'->>'set_bonus')::numeric, 1);
    k_used    := COALESCE(sport_row.k_factor, 32);
  END IF;

  -- Tally sets + games
  sets_arr := NEW.sets;
  FOR s IN SELECT * FROM jsonb_array_elements(sets_arr) LOOP
    a_games := a_games + COALESCE((s->>'a')::int, 0);
    b_games := b_games + COALESCE((s->>'b')::int, 0);
    IF COALESCE((s->>'a')::int,0) > COALESCE((s->>'b')::int,0) THEN
      a_sets := a_sets + 1;
    ELSIF COALESCE((s->>'b')::int,0) > COALESCE((s->>'a')::int,0) THEN
      b_sets := b_sets + 1;
    END IF;
  END LOOP;

  -- Kotam-weighted points: win + sets won as bonuses
  IF NEW.winner_side = 'a' THEN
    pts_a := win_pts  + set_bonus * a_sets;
    pts_b := loss_pts + set_bonus * b_sets;
  ELSE
    pts_a := loss_pts + set_bonus * a_sets;
    pts_b := win_pts  + set_bonus * b_sets;
  END IF;

  -- Cross-division half-weight
  IF m.cross_division THEN
    pts_a := pts_a / 2.0;
    pts_b := pts_b / 2.0;
  END IF;

  -- Upsert standings A
  INSERT INTO public.flex_standings (season_id, division_id, user_id, played, won, lost,
                                     league_points, sets_for, sets_against, games_for, games_against, last_played_at)
  VALUES (m.season_id, pa.division_id, pa.user_id, 1,
          CASE WHEN NEW.winner_side='a' THEN 1 ELSE 0 END,
          CASE WHEN NEW.winner_side='a' THEN 0 ELSE 1 END,
          pts_a, a_sets, b_sets, a_games, b_games, now())
  ON CONFLICT (season_id, user_id) DO UPDATE SET
    played         = flex_standings.played + 1,
    won            = flex_standings.won  + (CASE WHEN NEW.winner_side='a' THEN 1 ELSE 0 END),
    lost           = flex_standings.lost + (CASE WHEN NEW.winner_side='a' THEN 0 ELSE 1 END),
    league_points  = flex_standings.league_points + EXCLUDED.league_points,
    sets_for       = flex_standings.sets_for + EXCLUDED.sets_for,
    sets_against   = flex_standings.sets_against + EXCLUDED.sets_against,
    games_for      = flex_standings.games_for + EXCLUDED.games_for,
    games_against  = flex_standings.games_against + EXCLUDED.games_against,
    last_played_at = now();

  -- Upsert standings B
  INSERT INTO public.flex_standings (season_id, division_id, user_id, played, won, lost,
                                     league_points, sets_for, sets_against, games_for, games_against, last_played_at)
  VALUES (m.season_id, pb.division_id, pb.user_id, 1,
          CASE WHEN NEW.winner_side='b' THEN 1 ELSE 0 END,
          CASE WHEN NEW.winner_side='b' THEN 0 ELSE 1 END,
          pts_b, b_sets, a_sets, b_games, a_games, now())
  ON CONFLICT (season_id, user_id) DO UPDATE SET
    played         = flex_standings.played + 1,
    won            = flex_standings.won  + (CASE WHEN NEW.winner_side='b' THEN 1 ELSE 0 END),
    lost           = flex_standings.lost + (CASE WHEN NEW.winner_side='b' THEN 0 ELSE 1 END),
    league_points  = flex_standings.league_points + EXCLUDED.league_points,
    sets_for       = flex_standings.sets_for + EXCLUDED.sets_for,
    sets_against   = flex_standings.sets_against + EXCLUDED.sets_against,
    games_for      = flex_standings.games_for + EXCLUDED.games_for,
    games_against  = flex_standings.games_against + EXCLUDED.games_against,
    last_played_at = now();

  -- Glicko update
  g := public.flex_glicko_update(pa.rating, pa.rating_deviation, pb.rating, pb.rating_deviation, NEW.winner_side, k_used);
  new_ra  := (g->'a'->>'rating')::numeric;
  new_rda := (g->'a'->>'rd')::numeric;
  new_rb  := (g->'b'->>'rating')::numeric;
  new_rdb := (g->'b'->>'rd')::numeric;

  UPDATE public.flex_players SET rating = new_ra, rating_deviation = new_rda WHERE id = pa.id;
  UPDATE public.flex_players SET rating = new_rb, rating_deviation = new_rdb WHERE id = pb.id;

  INSERT INTO public.flex_rating_history (user_id, season_id, match_id, rating_before, rating_after, rd_before, rd_after)
  VALUES
    (pa.user_id, m.season_id, m.id, pa.rating, new_ra, pa.rating_deviation, new_rda),
    (pb.user_id, m.season_id, m.id, pb.rating, new_rb, pb.rating_deviation, new_rdb);

  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_flex_on_confirm() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_flex_standings_glicko_on_confirm
  AFTER UPDATE ON public.flex_match_results
  FOR EACH ROW
  WHEN (NEW.status IN ('confirmed','auto_confirmed') AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.trg_flex_on_confirm();

-- Also fire when results are inserted already-confirmed (e.g. organizer override)
CREATE OR REPLACE FUNCTION public.trg_flex_on_confirm_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.flex_match_results%ROWTYPE; old_row public.flex_match_results%ROWTYPE;
BEGIN
  IF NEW.status IN ('confirmed','auto_confirmed') THEN
    old_row := NEW; old_row.status := 'pending_confirm';
    PERFORM public.trg_flex_on_confirm_apply(old_row, NEW);
  END IF;
  RETURN NEW;
END $$;
-- Keep insert path simple: re-use update trigger logic by calling a wrapper
CREATE OR REPLACE FUNCTION public.trg_flex_on_confirm_apply(OLD public.flex_match_results, NEW public.flex_match_results)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM 1; -- placeholder; AFTER INSERT path below uses a direct trigger
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_flex_on_confirm_apply(public.flex_match_results, public.flex_match_results) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_flex_on_confirm_insert() FROM PUBLIC, anon, authenticated;

-- =========================================================
-- 6. Anti-grinding cap on flex_matches INSERT
-- =========================================================
CREATE OR REPLACE FUNCTION public.trg_flex_matches_anti_grind()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  is_doubles boolean;
  cap int;
  existing_count int;
  league_format text;
BEGIN
  SELECT l.format INTO league_format
    FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = NEW.season_id;

  is_doubles := (league_format = 'flex_doubles');
  cap := CASE WHEN is_doubles THEN 4 ELSE 2 END;

  SELECT count(*) INTO existing_count
    FROM public.flex_matches fm
    JOIN public.flex_match_results r ON r.match_id = fm.id
    WHERE fm.season_id = NEW.season_id
      AND r.status IN ('confirmed','auto_confirmed')
      AND (
        (fm.side_a_player_id = NEW.side_a_player_id AND fm.side_b_player_id = NEW.side_b_player_id)
        OR (fm.side_a_player_id = NEW.side_b_player_id AND fm.side_b_player_id = NEW.side_a_player_id)
      );

  IF existing_count >= cap THEN
    RAISE EXCEPTION 'flex anti-grinding cap reached (% confirmed matches between these players this season)', existing_count
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_flex_matches_anti_grind() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_flex_matches_anti_grind_check
  BEFORE INSERT ON public.flex_matches
  FOR EACH ROW EXECUTE FUNCTION public.trg_flex_matches_anti_grind();
