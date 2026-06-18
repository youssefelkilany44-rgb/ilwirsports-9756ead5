
-- Drop the placeholder stubs from the prior migration
DROP FUNCTION IF EXISTS public.trg_flex_on_confirm_insert() CASCADE;
DROP FUNCTION IF EXISTS public.trg_flex_on_confirm_apply(public.flex_match_results, public.flex_match_results) CASCADE;

-- Shared apply function: takes a confirmed result row and applies standings + Glicko
CREATE OR REPLACE FUNCTION public.flex_apply_confirmed_result(_result_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r              public.flex_match_results%ROWTYPE;
  m              public.flex_matches%ROWTYPE;
  pa             public.flex_players%ROWTYPE;
  pb             public.flex_players%ROWTYPE;
  sport_row      public.flex_sport_config%ROWTYPE;
  league_sport   text;
  s              jsonb;
  a_sets int := 0; b_sets int := 0; a_games int := 0; b_games int := 0;
  win_pts numeric := 3; loss_pts numeric := 1; set_bonus numeric := 1;
  pts_a numeric; pts_b numeric;
  k_used numeric := 32; g jsonb;
  new_ra numeric; new_rb numeric; new_rda numeric; new_rdb numeric;
BEGIN
  SELECT * INTO r FROM public.flex_match_results WHERE id = _result_id;
  SELECT * INTO m FROM public.flex_matches WHERE id = r.match_id;
  SELECT * INTO pa FROM public.flex_players WHERE id = m.side_a_player_id;
  SELECT * INTO pb FROM public.flex_players WHERE id = m.side_b_player_id;

  SELECT l.sport INTO league_sport
    FROM public.league_seasons s2 JOIN public.leagues l ON l.id = s2.league_id
    WHERE s2.id = m.season_id;
  SELECT * INTO sport_row FROM public.flex_sport_config WHERE sport = league_sport;
  IF FOUND THEN
    win_pts   := COALESCE((sport_row.scoring->'kotam'->>'win')::numeric, 3);
    loss_pts  := COALESCE((sport_row.scoring->'kotam'->>'loss')::numeric, 1);
    set_bonus := COALESCE((sport_row.scoring->'kotam'->>'set_bonus')::numeric, 1);
    k_used    := COALESCE(sport_row.k_factor, 32);
  END IF;

  FOR s IN SELECT * FROM jsonb_array_elements(r.sets) LOOP
    a_games := a_games + COALESCE((s->>'a')::int, 0);
    b_games := b_games + COALESCE((s->>'b')::int, 0);
    IF COALESCE((s->>'a')::int,0) > COALESCE((s->>'b')::int,0) THEN a_sets := a_sets + 1;
    ELSIF COALESCE((s->>'b')::int,0) > COALESCE((s->>'a')::int,0) THEN b_sets := b_sets + 1;
    END IF;
  END LOOP;

  IF r.winner_side = 'a' THEN
    pts_a := win_pts  + set_bonus * a_sets;
    pts_b := loss_pts + set_bonus * b_sets;
  ELSE
    pts_a := loss_pts + set_bonus * a_sets;
    pts_b := win_pts  + set_bonus * b_sets;
  END IF;
  IF m.cross_division THEN pts_a := pts_a/2.0; pts_b := pts_b/2.0; END IF;

  INSERT INTO public.flex_standings (season_id, division_id, user_id, played, won, lost,
                                     league_points, sets_for, sets_against, games_for, games_against, last_played_at)
  VALUES (m.season_id, pa.division_id, pa.user_id, 1,
          CASE WHEN r.winner_side='a' THEN 1 ELSE 0 END,
          CASE WHEN r.winner_side='a' THEN 0 ELSE 1 END,
          pts_a, a_sets, b_sets, a_games, b_games, now())
  ON CONFLICT (season_id, user_id) DO UPDATE SET
    played=flex_standings.played+1,
    won=flex_standings.won+(CASE WHEN r.winner_side='a' THEN 1 ELSE 0 END),
    lost=flex_standings.lost+(CASE WHEN r.winner_side='a' THEN 0 ELSE 1 END),
    league_points=flex_standings.league_points+EXCLUDED.league_points,
    sets_for=flex_standings.sets_for+EXCLUDED.sets_for,
    sets_against=flex_standings.sets_against+EXCLUDED.sets_against,
    games_for=flex_standings.games_for+EXCLUDED.games_for,
    games_against=flex_standings.games_against+EXCLUDED.games_against,
    last_played_at=now();

  INSERT INTO public.flex_standings (season_id, division_id, user_id, played, won, lost,
                                     league_points, sets_for, sets_against, games_for, games_against, last_played_at)
  VALUES (m.season_id, pb.division_id, pb.user_id, 1,
          CASE WHEN r.winner_side='b' THEN 1 ELSE 0 END,
          CASE WHEN r.winner_side='b' THEN 0 ELSE 1 END,
          pts_b, b_sets, a_sets, b_games, a_games, now())
  ON CONFLICT (season_id, user_id) DO UPDATE SET
    played=flex_standings.played+1,
    won=flex_standings.won+(CASE WHEN r.winner_side='b' THEN 1 ELSE 0 END),
    lost=flex_standings.lost+(CASE WHEN r.winner_side='b' THEN 0 ELSE 1 END),
    league_points=flex_standings.league_points+EXCLUDED.league_points,
    sets_for=flex_standings.sets_for+EXCLUDED.sets_for,
    sets_against=flex_standings.sets_against+EXCLUDED.sets_against,
    games_for=flex_standings.games_for+EXCLUDED.games_for,
    games_against=flex_standings.games_against+EXCLUDED.games_against,
    last_played_at=now();

  g := public.flex_glicko_update(pa.rating, pa.rating_deviation, pb.rating, pb.rating_deviation, r.winner_side, k_used);
  new_ra:=(g->'a'->>'rating')::numeric; new_rda:=(g->'a'->>'rd')::numeric;
  new_rb:=(g->'b'->>'rating')::numeric; new_rdb:=(g->'b'->>'rd')::numeric;
  UPDATE public.flex_players SET rating=new_ra, rating_deviation=new_rda WHERE id=pa.id;
  UPDATE public.flex_players SET rating=new_rb, rating_deviation=new_rdb WHERE id=pb.id;

  INSERT INTO public.flex_rating_history (user_id, season_id, match_id, rating_before, rating_after, rd_before, rd_after)
  VALUES
    (pa.user_id, m.season_id, m.id, pa.rating, new_ra, pa.rating_deviation, new_rda),
    (pb.user_id, m.season_id, m.id, pb.rating, new_rb, pb.rating_deviation, new_rdb);
END $$;
REVOKE EXECUTE ON FUNCTION public.flex_apply_confirmed_result(uuid) FROM PUBLIC, anon, authenticated;

-- Replace prior UPDATE trigger function with a thin wrapper
DROP TRIGGER IF EXISTS trg_flex_standings_glicko_on_confirm ON public.flex_match_results;
DROP FUNCTION IF EXISTS public.trg_flex_on_confirm() CASCADE;

CREATE OR REPLACE FUNCTION public.trg_flex_on_confirm_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.status IN ('confirmed','auto_confirmed')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public.flex_apply_confirmed_result(NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_flex_on_confirm_update() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_flex_standings_glicko_on_confirm_update
  AFTER UPDATE ON public.flex_match_results
  FOR EACH ROW EXECUTE FUNCTION public.trg_flex_on_confirm_update();

CREATE OR REPLACE FUNCTION public.trg_flex_on_confirm_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.status IN ('confirmed','auto_confirmed') THEN
    PERFORM public.flex_apply_confirmed_result(NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_flex_on_confirm_insert() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_flex_standings_glicko_on_confirm_insert
  AFTER INSERT ON public.flex_match_results
  FOR EACH ROW EXECUTE FUNCTION public.trg_flex_on_confirm_insert();
