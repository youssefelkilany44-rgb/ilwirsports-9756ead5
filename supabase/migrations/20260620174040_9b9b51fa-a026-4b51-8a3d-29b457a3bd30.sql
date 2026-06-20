DO $$
DECLARE
  lg_ids uuid[];
  ss_ids uuid[];
  fm_ids uuid[];
  tr_ids uuid[];
  tm_ids uuid[];
BEGIN
  SELECT array_agg(id) INTO lg_ids FROM leagues WHERE name ILIKE '%proof%';
  IF lg_ids IS NULL THEN RAISE NOTICE 'No Proof leagues'; RETURN; END IF;

  SELECT array_agg(id) INTO ss_ids FROM league_seasons WHERE league_id = ANY(lg_ids);
  SELECT array_agg(id) INTO fm_ids FROM flex_matches WHERE season_id = ANY(COALESCE(ss_ids,'{}'::uuid[]));
  SELECT array_agg(id) INTO tr_ids FROM tournaments WHERE league_season_id = ANY(COALESCE(ss_ids,'{}'::uuid[]));

  IF fm_ids IS NOT NULL THEN
    UPDATE sessions SET flex_match_id = NULL WHERE flex_match_id = ANY(fm_ids);
    DELETE FROM flex_rating_history WHERE match_id = ANY(fm_ids);
    DELETE FROM flex_match_attendance WHERE match_id = ANY(fm_ids);
    DELETE FROM flex_match_results WHERE match_id = ANY(fm_ids);
    DELETE FROM flex_matches WHERE id = ANY(fm_ids);
  END IF;

  IF tr_ids IS NOT NULL THEN
    SELECT array_agg(id) INTO tm_ids FROM tournament_matches WHERE tournament_id = ANY(tr_ids);
    IF tm_ids IS NOT NULL THEN
      DELETE FROM tournament_mvp_votes WHERE match_id = ANY(tm_ids);
    END IF;
    DELETE FROM tournament_matches WHERE tournament_id = ANY(tr_ids);
    DELETE FROM tournament_registrations WHERE tournament_id = ANY(tr_ids);
    DELETE FROM tournament_teams WHERE tournament_id = ANY(tr_ids);
    DELETE FROM tournaments WHERE id = ANY(tr_ids);
  END IF;

  IF ss_ids IS NOT NULL THEN
    DELETE FROM flex_standings WHERE season_id = ANY(ss_ids);
    DELETE FROM flex_players WHERE season_id = ANY(ss_ids);
    DELETE FROM league_standings WHERE season_id = ANY(ss_ids);
    DELETE FROM league_fixtures WHERE season_id = ANY(ss_ids);
    DELETE FROM league_teams WHERE season_id = ANY(ss_ids);
    DELETE FROM league_seasons WHERE id = ANY(ss_ids);
  END IF;

  DELETE FROM league_divisions WHERE league_id = ANY(lg_ids);
  DELETE FROM leagues WHERE id = ANY(lg_ids);
END $$;