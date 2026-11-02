-- P2-03 fixture-stage subset. Forward only; no season-close changes.
-- Forward timestamp allocated 2026-11-02 14:29:02 MYT after source
-- 20261102020500_guest_review_attended_eligibility.sql.
-- Provenance: codex/028-cfix-p2@54d09a0cd, originally
-- 20261101103000_league_staff_fixture_rpc.sql (introduced in 86bb6d4b7).
-- Before release, reconcile excluded 20261026180000 migration and target history.
-- Not applied.

SET lock_timeout = '8s';

-- Preflight: fixture_id must have an immediate, non-deferrable cascading FK
-- to league_fixtures(id) on all four tables. The writer rechecks this catalog
-- state after acquiring relation locks so later schema drift also fails closed.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (VALUES
      ('public.league_fixture_squads'::regclass),
      ('public.league_fixture_media'::regclass),
      ('public.league_match_events'::regclass),
      ('public.league_mvp_votes'::regclass)
    ) expected(relid)
    WHERE NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint c
       WHERE c.contype = 'f' AND c.conrelid = expected.relid
         AND c.confrelid = 'public.league_fixtures'::regclass
         AND c.confdeltype = 'c' AND NOT c.condeferrable AND NOT c.condeferred
         AND c.conkey = ARRAY[(SELECT a.attnum FROM pg_catalog.pg_attribute a
           WHERE a.attrelid = expected.relid AND a.attname = 'fixture_id' AND NOT a.attisdropped)]
         AND c.confkey = ARRAY[(SELECT a.attnum FROM pg_catalog.pg_attribute a
           WHERE a.attrelid = c.confrelid AND a.attname = 'id' AND NOT a.attisdropped)]
    )
  ) THEN
    RAISE EXCEPTION 'Fixture data protection could not be verified. Contact an administrator before regenerating.' USING ERRCODE = '55000';
  END IF;
END
$$;
-- End fixture FK preflight.

-- Stage holders may need to select the league's seasons even when public RLS
-- hides a draft or hidden league. Return only the fields needed by the fixture
-- panel, after checking the caller's grant for the requested league.
CREATE OR REPLACE FUNCTION public.league_staff_fixture_seasons(p_league_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_authorized boolean;
  v_seasons jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to view fixture seasons' USING ERRCODE = '42501';
  END IF;

  SELECT (l.organizer_id = v_actor
    OR public.has_role(v_actor, 'admin'::public.app_role)
    OR public.is_league_staff(l.id, 'fixtures'))
    INTO v_authorized
    FROM public.leagues l
   WHERE l.id = p_league_id;
  IF NOT FOUND OR NOT coalesce(v_authorized, false) THEN
    RAISE EXCEPTION 'You do not hold the fixtures stage for this league' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id,
      'name', s.name,
      'status', s.status,
      'created_at', s.created_at
    ) ORDER BY s.created_at, s.id), '[]'::jsonb)
    INTO v_seasons
    FROM public.league_seasons s
   WHERE s.league_id = p_league_id;
  RETURN v_seasons;
END
$$;

-- The fixture panel needs team identifiers and roster sizes, not financial or
-- captain data. Check the league and stage inside the projection itself.
CREATE OR REPLACE FUNCTION public.league_staff_fixture_inputs(p_season_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_league uuid;
  v_organizer uuid;
  v_sport text;
  v_teams jsonb;
  v_played integer;
  v_fixture_version text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to build a schedule' USING ERRCODE = '42501';
  END IF;
  SELECT s.league_id, l.organizer_id, l.sport
    INTO v_league, v_organizer, v_sport
    FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
   WHERE s.id = p_season_id;
  IF v_league IS NULL THEN
    RAISE EXCEPTION 'Season not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT coalesce((v_organizer = v_actor
    OR public.has_role(v_actor, 'admin'::public.app_role)
    OR public.is_league_staff(v_league, 'fixtures')), false) THEN
    RAISE EXCEPTION 'You do not hold the fixtures stage for this league' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'roster_count',
    (SELECT count(*)::integer FROM public.league_team_players p WHERE p.team_id = t.id))
    ORDER BY t.created_at, t.id), '[]'::jsonb)
    INTO v_teams
    FROM public.league_teams t
   WHERE t.season_id = p_season_id AND t.status = 'confirmed';
  SELECT count(*)::integer INTO v_played FROM public.league_fixtures
   WHERE season_id = p_season_id AND status = 'played';
  SELECT md5(coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.id)::text, '[]'))
    INTO v_fixture_version
    FROM public.league_fixtures f
   WHERE f.season_id = p_season_id;
  RETURN jsonb_build_object(
    'sport', v_sport,
    'teams', v_teams,
    'played_count', v_played,
    'fixture_version', v_fixture_version
  );
END
$$;

-- Replace the unsafe three-argument RPC if it exists. Do not use CASCADE: any
-- unexpected SQL dependency must stop the migration for review.
DROP FUNCTION IF EXISTS public.league_staff_write_fixtures(uuid, jsonb, boolean);

CREATE OR REPLACE FUNCTION public.league_staff_write_fixtures(
  p_season_id uuid,
  p_fixtures jsonb,
  p_replace_played boolean,
  p_expected_fixture_version text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_league uuid;
  v_organizer uuid;
  v_sport text;
  v_min integer;
  v_max integer;
  v_played integer;
  v_team_count integer;
  v_max_round integer;
  v_elem jsonb;
  v_home uuid;
  v_away uuid;
  v_season_status public.league_season_status;
  v_fixture_version text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to build a schedule' USING ERRCODE = '42501';
  END IF;
  SELECT s.league_id, s.status, l.organizer_id, lower(coalesce(l.sport, ''))
    INTO v_league, v_season_status, v_organizer, v_sport
    FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
   WHERE s.id = p_season_id FOR UPDATE OF s;
  IF v_league IS NULL THEN
    RAISE EXCEPTION 'Season not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT coalesce((v_organizer = v_actor
    OR public.has_role(v_actor, 'admin'::public.app_role)
    OR public.is_league_staff(v_league, 'fixtures')), false) THEN
    RAISE EXCEPTION 'You do not hold the fixtures stage for this league' USING ERRCODE = '42501';
  END IF;
  IF v_season_status IN (
    'completed'::public.league_season_status,
    'archived'::public.league_season_status
  ) THEN
    RAISE EXCEPTION 'Fixtures cannot be regenerated for a completed or archived season' USING ERRCODE = '55000';
  END IF;
  IF p_expected_fixture_version IS NULL OR p_expected_fixture_version !~ '^[0-9a-f]{32}$' THEN
    RAISE EXCEPTION 'A current fixture snapshot is required' USING ERRCODE = '22023';
  END IF;
  IF p_fixtures IS NULL OR jsonb_typeof(p_fixtures) <> 'array' OR jsonb_array_length(p_fixtures) = 0 THEN
    RAISE EXCEPTION 'The schedule must be a non-empty list of fixtures' USING ERRCODE = '22023';
  END IF;

  -- Serialize replacements and hold the team status and existing results stable
  -- through validation and replacement. The ordinary roster rules remain in force.
  PERFORM t.id FROM public.league_teams t WHERE t.season_id = p_season_id ORDER BY t.id FOR UPDATE;
  PERFORM p.id FROM public.league_team_players p JOIN public.league_teams t ON t.id = p.team_id
   WHERE t.season_id = p_season_id ORDER BY p.id FOR UPDATE OF p;
  -- The fixture FOR UPDATE locks also conflict with FK key-share checks for
  -- new or reassigned children. Lock existing children to serialize their
  -- updates and deletes until validation and replacement finish.
  PERFORM f.id FROM public.league_fixtures f WHERE f.season_id = p_season_id ORDER BY f.id FOR UPDATE;
  PERFORM c.id FROM public.league_fixture_squads c JOIN public.league_fixtures f ON f.id = c.fixture_id
   WHERE f.season_id = p_season_id ORDER BY c.id FOR UPDATE OF c;
  PERFORM c.id FROM public.league_fixture_media c JOIN public.league_fixtures f ON f.id = c.fixture_id
   WHERE f.season_id = p_season_id ORDER BY c.id FOR UPDATE OF c;
  PERFORM c.id FROM public.league_match_events c JOIN public.league_fixtures f ON f.id = c.fixture_id
   WHERE f.season_id = p_season_id ORDER BY c.id FOR UPDATE OF c;
  PERFORM c.id FROM public.league_mvp_votes c JOIN public.league_fixtures f ON f.id = c.fixture_id
   WHERE f.season_id = p_season_id ORDER BY c.id FOR UPDATE OF c;
  IF EXISTS (
    SELECT 1 FROM (VALUES
      ('public.league_fixture_squads'::regclass),
      ('public.league_fixture_media'::regclass),
      ('public.league_match_events'::regclass),
      ('public.league_mvp_votes'::regclass)
    ) expected(relid)
    WHERE NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint c
       WHERE c.contype = 'f' AND c.conrelid = expected.relid
         AND c.confrelid = 'public.league_fixtures'::regclass
         AND c.confdeltype = 'c' AND NOT c.condeferrable AND NOT c.condeferred
         AND c.conkey = ARRAY[(SELECT a.attnum FROM pg_catalog.pg_attribute a
           WHERE a.attrelid = expected.relid AND a.attname = 'fixture_id' AND NOT a.attisdropped)]
         AND c.confkey = ARRAY[(SELECT a.attnum FROM pg_catalog.pg_attribute a
           WHERE a.attrelid = c.confrelid AND a.attname = 'id' AND NOT a.attisdropped)]
    )
  ) THEN
    RAISE EXCEPTION 'Fixture data protection could not be verified. Contact an administrator before regenerating.' USING ERRCODE = '55000';
  END IF;
  SELECT md5(coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.id)::text, '[]'))
    INTO v_fixture_version
    FROM public.league_fixtures f
   WHERE f.season_id = p_season_id;
  IF v_fixture_version IS DISTINCT FROM p_expected_fixture_version THEN
    RAISE EXCEPTION 'Schedule changed. Refresh and confirm again' USING ERRCODE = '40001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.league_fixtures f WHERE f.season_id = p_season_id AND (
      EXISTS (SELECT 1 FROM public.league_fixture_squads c WHERE c.fixture_id = f.id)
      OR EXISTS (SELECT 1 FROM public.league_fixture_media c WHERE c.fixture_id = f.id)
      OR EXISTS (SELECT 1 FROM public.league_match_events c WHERE c.fixture_id = f.id)
      OR EXISTS (SELECT 1 FROM public.league_mvp_votes c WHERE c.fixture_id = f.id)
    )
  ) THEN
    RAISE EXCEPTION 'Existing fixtures contain linked squad, media, match event or MVP records. Review and remove them before regenerating.' USING ERRCODE = '55000';
  END IF;
  SELECT count(*)::integer INTO v_team_count FROM public.league_teams
   WHERE season_id = p_season_id AND status = 'confirmed';
  IF v_team_count < 2 OR jsonb_array_length(p_fixtures) <> v_team_count * (v_team_count - 1) THEN
    RAISE EXCEPTION 'Schedule must include all confirmed teams in both legs' USING ERRCODE = '22023';
  END IF;
  v_max_round := 2 * CASE WHEN v_team_count % 2 = 0 THEN v_team_count - 1 ELSE v_team_count END;
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_fixtures) LOOP
    IF jsonb_typeof(v_elem) <> 'object'
       OR coalesce(v_elem->>'round', '') !~ '^[1-9][0-9]{0,2}$'
       OR coalesce(v_elem->>'home_team_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR coalesce(v_elem->>'away_team_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Every fixture needs a round and two different teams' USING ERRCODE = '22023';
    END IF;
    IF (v_elem->>'round')::integer > v_max_round THEN
      RAISE EXCEPTION 'Fixture round is outside the season schedule' USING ERRCODE = '22023';
    END IF;
    v_home := (v_elem->>'home_team_id')::uuid;
    v_away := (v_elem->>'away_team_id')::uuid;
    IF v_home = v_away OR (SELECT count(*) FROM public.league_teams t
      WHERE t.id IN (v_home, v_away) AND t.season_id = p_season_id AND t.status = 'confirmed') <> 2 THEN
      RAISE EXCEPTION 'Both teams must be confirmed in this season' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_fixtures) e
    GROUP BY (e->>'home_team_id')::uuid, (e->>'away_team_id')::uuid HAVING count(*) <> 1
  ) OR EXISTS (
    SELECT 1 FROM (
      SELECT (e->>'round')::integer AS round, (e->>'home_team_id')::uuid AS team_id FROM jsonb_array_elements(p_fixtures) e
      UNION ALL
      SELECT (e->>'round')::integer, (e->>'away_team_id')::uuid FROM jsonb_array_elements(p_fixtures) e
    ) pairings GROUP BY round, team_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'The schedule contains duplicate pairings or rounds' USING ERRCODE = '22023';
  END IF;

  -- Mirrors src/lib/roster-rules.ts, including its sport-slug fallback order.
  v_min := CASE
    WHEN v_sport LIKE '%football%' THEN 11
    WHEN v_sport LIKE '%futsal%' THEN 5
    WHEN v_sport LIKE '%basketball%' THEN 5
    WHEN v_sport LIKE '%volleyball%' THEN 6
    WHEN v_sport LIKE '%badminton%' THEN 2
    WHEN v_sport LIKE '%tennis%' THEN 2
    WHEN v_sport LIKE '%padel%' THEN 2
    WHEN v_sport LIKE '%pickleball%' THEN 2
    WHEN v_sport LIKE '%cricket%' THEN 11
    WHEN v_sport LIKE '%rugby%' THEN 15
    WHEN v_sport LIKE '%netball%' THEN 7 ELSE 2 END;
  v_max := CASE
    WHEN v_sport LIKE '%football%' THEN 23
    WHEN v_sport LIKE '%futsal%' THEN 14
    WHEN v_sport LIKE '%basketball%' THEN 15
    WHEN v_sport LIKE '%volleyball%' THEN 14
    WHEN v_sport LIKE '%badminton%' THEN 6
    WHEN v_sport LIKE '%tennis%' THEN 6
    WHEN v_sport LIKE '%padel%' THEN 6
    WHEN v_sport LIKE '%pickleball%' THEN 6
    WHEN v_sport LIKE '%cricket%' THEN 16
    WHEN v_sport LIKE '%rugby%' THEN 23
    WHEN v_sport LIKE '%netball%' THEN 12 ELSE 30 END;
  IF EXISTS (
    SELECT 1 FROM public.league_teams t
     WHERE t.season_id = p_season_id AND t.status = 'confirmed'
       AND (SELECT count(*) FROM public.league_team_players p WHERE p.team_id = t.id) NOT BETWEEN v_min AND v_max
  ) THEN
    RAISE EXCEPTION 'A confirmed team has an invalid roster size' USING ERRCODE = '22023';
  END IF;

  SELECT count(*)::integer INTO v_played FROM public.league_fixtures
   WHERE season_id = p_season_id AND status = 'played';
  IF v_played > 0 AND NOT coalesce(p_replace_played, false) THEN
    RAISE EXCEPTION '% result(s) already recorded; regenerating would erase them', v_played USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.league_fixtures WHERE season_id = p_season_id;
  INSERT INTO public.league_fixtures (season_id, round, home_team_id, away_team_id, status)
  SELECT p_season_id, (e->>'round')::integer, (e->>'home_team_id')::uuid,
         (e->>'away_team_id')::uuid, 'scheduled'::public.league_fixture_status
    FROM jsonb_array_elements(p_fixtures) e;
  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (v_actor, 'league_fixtures.write', 'league_seasons', p_season_id::text,
    jsonb_build_object('league_id', v_league, 'fixtures', jsonb_array_length(p_fixtures), 'replaced_results', v_played));
  RETURN jsonb_build_object('ok', true, 'count', jsonb_array_length(p_fixtures), 'replaced_results', v_played);
END
$$;

REVOKE ALL ON FUNCTION public.league_staff_fixture_seasons(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.league_staff_fixture_inputs(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.league_staff_write_fixtures(uuid, jsonb, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.league_staff_fixture_seasons(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.league_staff_fixture_inputs(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.league_staff_write_fixtures(uuid, jsonb, boolean, text) TO authenticated;
