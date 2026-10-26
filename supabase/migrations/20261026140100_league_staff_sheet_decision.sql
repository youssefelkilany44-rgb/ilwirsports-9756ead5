-- 024 T029 (M2): league staff sheet decision.
-- Source: specs/024-team-league-phase-a/tasks.md T029; spec FR-020, FR-021, FR-022, FR-023, FR-026, SC-006;
-- spec A-3 and O-1 (a staff decision is an explicit override of the two-captain rule, recorded with a reason).
-- Forward-only. One function. No table DDL, no DROP, no TRUNCATE, no trigger change.
-- Reuses: is_league_staff (M1), recompute via trg_league_fixture_recompute (20260618005400, gate 20261003108500),
-- the sheet lock tg_league_match_events_sheet_lock (20260831070000), the events guard (20260831060000).
--
-- Standings: the fixture UPDATE fires trg_league_fixture_recompute once per row. A confirm, uphold or void is one
-- UPDATE, so one recompute. An amend of a pending or confirmed sheet first moves the sheet to draft (the sheet lock
-- refuses event writes while a sheet is pending or confirmed), then writes the final state: two recomputes inside
-- one transaction, one change visible on commit. Only confirmed sheets on played fixtures feed the table.
--
-- Live verification (owner-gated apply, T055; read-only SELECTs):
--   select proname, prosecdef, proconfig from pg_proc where proname = 'league_staff_decide_sheet';
--   select grantee, privilege_type from information_schema.routine_privileges
--    where routine_schema = 'public' and routine_name = 'league_staff_decide_sheet';
--   select count(*) from public.admin_audit_log where action like 'league_sheet.%';

SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.league_staff_decide_sheet(
  p_fixture_id uuid,
  p_action text,
  p_reason text,
  p_events jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_actor_email text;
  v_reason text;
  v_league uuid;
  v_season uuid;
  v_home uuid;
  v_away uuid;
  v_status public.league_fixture_status;
  v_sheet public.league_sheet_status;
  v_before_home integer;
  v_before_away integer;
  v_final_home integer;
  v_final_away integer;
  v_new_status public.league_fixture_status;
  v_new_sheet public.league_sheet_status;
  v_events_before integer := 0;
  v_events_after integer := 0;
  v_unlocked boolean := false;
  v_elem jsonb;
  v_minute integer;
  v_note text;
BEGIN
  -- An explicit JSON null is the same as no event list.
  IF p_events IS NOT NULL AND jsonb_typeof(p_events) = 'null' THEN
    p_events := NULL;
  END IF;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to decide a score sheet' USING ERRCODE = '42501';
  END IF;

  v_reason := btrim(coalesce(p_reason, ''));
  IF char_length(v_reason) < 8 THEN
    RAISE EXCEPTION 'The reason must be at least 8 characters' USING ERRCODE = '22023';
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('confirm', 'uphold', 'amend', 'void') THEN
    RAISE EXCEPTION 'Choose confirm, uphold, amend or void' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'amend' THEN
    IF p_events IS NULL OR jsonb_typeof(p_events) <> 'object' THEN
      RAISE EXCEPTION 'An amend needs both scores and the event list' USING ERRCODE = '22023';
    END IF;
    IF NOT (
      coalesce(p_events->>'home_score', '') ~ '^[0-9]{1,2}$'
      AND coalesce(p_events->>'away_score', '') ~ '^[0-9]{1,2}$'
    ) THEN
      RAISE EXCEPTION 'Scores must be whole numbers from 0 to 99' USING ERRCODE = '22023';
    END IF;
    -- Checked in sequence: jsonb_array_length raises on a non-array, so it must not share an OR with the type test.
    IF jsonb_typeof(p_events->'events') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'The event list must be an array of at most 200 events' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(p_events->'events') > 200 THEN
      RAISE EXCEPTION 'The event list must be an array of at most 200 events' USING ERRCODE = '22023';
    END IF;
  ELSIF p_events IS NOT NULL THEN
    RAISE EXCEPTION 'Only an amend takes an event list' USING ERRCODE = '22023';
  END IF;

  -- Lock the fixture for the rest of the transaction so two decisions cannot interleave.
  SELECT f.home_team_id, f.away_team_id, f.status, f.sheet_status, f.home_score, f.away_score,
         s.league_id, f.season_id
    INTO v_home, v_away, v_status, v_sheet, v_before_home, v_before_away, v_league, v_season
    FROM public.league_fixtures f
    JOIN public.league_seasons s ON s.id = f.season_id
   WHERE f.id = p_fixture_id
   FOR UPDATE OF f;
  IF NOT FOUND THEN
    -- Same error as a refused caller: an unknown fixture must not reveal itself to non-staff.
    RAISE EXCEPTION 'You cannot decide this score sheet' USING ERRCODE = '42501';
  END IF;

  IF NOT (
       public.has_role(v_actor, 'admin'::public.app_role)
    OR public.has_role(v_actor, 'super_admin'::public.app_role)
    OR public.has_role(v_actor, 'tournament_manager'::public.app_role)
    OR public.is_league_staff(v_league, 'results')
    OR public.is_league_staff(v_league, 'disputes')
  ) THEN
    RAISE EXCEPTION 'You cannot decide this score sheet' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_events_before FROM public.league_match_events WHERE fixture_id = p_fixture_id;

  -- State rules for each decision.
  IF p_action = 'void' THEN
    IF v_status = 'void' THEN
      RAISE EXCEPTION 'This match is already void' USING ERRCODE = '22023';
    END IF;
    -- A void match counts for neither team. Its sheet is closed as draft, so no dispute stays open and
    -- the legacy scorers board (sheet confirmed or NULL) does not rank its events.
    v_new_status := 'void';
    v_new_sheet := 'draft';
  ELSIF p_action = 'confirm' THEN
    IF v_status <> 'played' THEN
      RAISE EXCEPTION 'Only a played match can be confirmed' USING ERRCODE = '22023';
    END IF;
    IF v_sheet = 'confirmed' THEN
      RAISE EXCEPTION 'This sheet is already confirmed' USING ERRCODE = '22023';
    END IF;
    v_new_status := 'played';
    v_new_sheet := 'confirmed';
  ELSIF p_action = 'uphold' THEN
    IF v_status <> 'played' THEN
      RAISE EXCEPTION 'Only a played match can be upheld' USING ERRCODE = '22023';
    END IF;
    IF v_sheet IS DISTINCT FROM 'disputed' THEN
      RAISE EXCEPTION 'Only a disputed sheet can be upheld' USING ERRCODE = '22023';
    END IF;
    v_new_status := 'played';
    v_new_sheet := 'confirmed';
  ELSE
    -- amend
    IF v_status <> 'played' THEN
      RAISE EXCEPTION 'Only a played match can be amended' USING ERRCODE = '22023';
    END IF;
    v_new_status := 'played';
    v_new_sheet := 'confirmed';
  END IF;

  IF p_action = 'amend' THEN
    -- The sheet lock refuses event writes while a sheet is pending or confirmed. Move it to draft first,
    -- inside this transaction; the final state below is what commits.
    IF v_sheet IN ('pending_confirm', 'confirmed') THEN
      UPDATE public.league_fixtures SET sheet_status = 'draft' WHERE id = p_fixture_id;
      v_unlocked := true;
    END IF;

    v_final_home := (p_events->>'home_score')::integer;
    v_final_away := (p_events->>'away_score')::integer;

    DELETE FROM public.league_match_events WHERE fixture_id = p_fixture_id;

    FOR v_elem IN SELECT value FROM jsonb_array_elements(p_events->'events') LOOP
      IF jsonb_typeof(v_elem) <> 'object' THEN
        RAISE EXCEPTION 'Each event must be an object' USING ERRCODE = '22023';
      END IF;
      IF (v_elem->>'side') IS NULL OR (v_elem->>'side') NOT IN ('home', 'away') THEN
        RAISE EXCEPTION 'Each event must name the home or away side' USING ERRCODE = '22023';
      END IF;
      IF (v_elem->>'kind') IS NULL OR (v_elem->>'kind') NOT IN ('goal', 'own_goal', 'assist', 'yellow', 'red') THEN
        RAISE EXCEPTION 'Each event kind must be goal, own goal, assist, yellow or red' USING ERRCODE = '22023';
      END IF;
      IF coalesce(v_elem->>'user_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'Each event needs a player' USING ERRCODE = '22023';
      END IF;

      v_minute := NULL;
      IF jsonb_typeof(v_elem->'minute') IS NOT NULL AND jsonb_typeof(v_elem->'minute') <> 'null' THEN
        IF coalesce(v_elem->>'minute', '') !~ '^[0-9]{1,3}$' THEN
          RAISE EXCEPTION 'Minute must be a whole number from 0 to 200' USING ERRCODE = '22023';
        END IF;
        -- Checked after the format test so the integer cast can never fail on bad input.
        IF (v_elem->>'minute')::integer > 200 THEN
          RAISE EXCEPTION 'Minute must be a whole number from 0 to 200' USING ERRCODE = '22023';
        END IF;
        v_minute := (v_elem->>'minute')::integer;
      END IF;

      v_note := NULLIF(btrim(coalesce(v_elem->>'note', '')), '');
      IF v_note IS NOT NULL AND char_length(v_note) > 200 THEN
        RAISE EXCEPTION 'Note must be 200 characters or fewer' USING ERRCODE = '22023';
      END IF;

      -- The events guard (20260831060000) still checks that the player was named for this match.
      INSERT INTO public.league_match_events (fixture_id, team_id, user_id, kind, minute, note, created_by)
      VALUES (
        p_fixture_id,
        CASE WHEN v_elem->>'side' = 'home' THEN v_home ELSE v_away END,
        (v_elem->>'user_id')::uuid,
        (v_elem->>'kind')::public.league_match_event_kind,
        v_minute,
        v_note,
        v_actor
      );
      v_events_after := v_events_after + 1;
    END LOOP;
  ELSE
    v_final_home := v_before_home;
    v_final_away := v_before_away;
    v_events_after := v_events_before;
  END IF;

  -- The one write that commits the decision. Fires the standings recompute for this fixture.
  UPDATE public.league_fixtures
     SET status = v_new_status,
         sheet_status = v_new_sheet,
         home_score = v_final_home,
         away_score = v_final_away
   WHERE id = p_fixture_id;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor,
    v_actor_email,
    'league_sheet.' || p_action,
    'league_fixture',
    p_fixture_id::text,
    jsonb_build_object(
      'league_id', v_league,
      'season_id', v_season,
      'decision', p_action,
      'reason', v_reason,
      'unlocked', v_unlocked,
      'before', jsonb_build_object(
        'status', v_status, 'sheet_status', v_sheet,
        'home_score', v_before_home, 'away_score', v_before_away,
        'event_count', v_events_before
      ),
      'after', jsonb_build_object(
        'status', v_new_status, 'sheet_status', v_new_sheet,
        'home_score', v_final_home, 'away_score', v_final_away,
        'event_count', v_events_after
      )
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'decision', p_action,
    'league_id', v_league,
    'fixture_id', p_fixture_id,
    'fixture_status', v_new_status,
    'sheet_status', v_new_sheet,
    'home_score', v_final_home,
    'away_score', v_final_away
  );
END
$$;

REVOKE ALL ON FUNCTION public.league_staff_decide_sheet(uuid, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.league_staff_decide_sheet(uuid, text, text, jsonb)
  TO authenticated;
