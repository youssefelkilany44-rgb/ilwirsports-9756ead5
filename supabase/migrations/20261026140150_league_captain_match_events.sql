-- 024-E · captain match events through SECURITY DEFINER RPCs.
-- Forward-only. Two functions. No table DDL, no policy change, no change to the sheet lock.
-- NOT APPLIED. Owner-gated apply per the migration runbook (lock_timeout first, dry run first).
--
-- Why: league_match_events has one write policy, "league match events organizer writes"
-- (20260831060000): organizer or admin only. A captain's direct INSERT or DELETE is refused by
-- RLS. The sheet lock trigger (20260831070000) also refuses any write while the sheet is
-- pending_confirm or confirmed. Captains therefore could not record events at all.
--
-- What this does: a captain calls one of two RPCs. Each checks, as the caller, that they are the
-- captain of the team concerned (league_teams.captain_user_id), that the fixture is played and the
-- sheet is still draft or disputed, and that the payload is well formed. Only then does the
-- function, running as its owner, write the row. The existing triggers still run on that write:
-- tg_league_match_events_guard (the player must be named for the match) and
-- tg_league_match_events_sheet_lock (no write once submitted). Each successful write leaves a row
-- in admin_audit_log. The organizer and admin paths are untouched; they keep the direct writes.
--
-- Live verification (owner-gated apply; read-only SELECTs):
--   select proname, prosecdef, proconfig from pg_proc
--    where proname in ('captain_add_league_match_event', 'captain_remove_league_match_event');
--   select grantee, privilege_type from information_schema.routine_privileges
--    where routine_schema = 'public' and routine_name in
--          ('captain_add_league_match_event', 'captain_remove_league_match_event');

SET lock_timeout = '8s';

-- ---------------------------------------------------------------------------
-- 1) captain_add_league_match_event: the captain of p_team_id records one event for a named player.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.captain_add_league_match_event(
  p_fixture_id uuid,
  p_team_id uuid,
  p_player_id uuid,
  p_kind text,
  p_minute integer DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_actor_email text;
  v_fixture public.league_fixtures%ROWTYPE;
  v_kind public.league_match_event_kind;
  v_note text := NULLIF(btrim(coalesce(p_note, '')), '');
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to enter match events' USING ERRCODE = '42501';
  END IF;
  IF p_fixture_id IS NULL OR p_team_id IS NULL OR p_player_id IS NULL OR p_kind IS NULL THEN
    RAISE EXCEPTION 'Fixture, team, player and kind are required' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_fixture FROM public.league_fixtures WHERE id = p_fixture_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture not found' USING ERRCODE = 'P0002';
  END IF;
  IF p_team_id IS DISTINCT FROM v_fixture.home_team_id AND p_team_id IS DISTINCT FROM v_fixture.away_team_id THEN
    RAISE EXCEPTION 'That team is not playing in this fixture' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_league_team_captain(p_team_id, v_actor) THEN
    RAISE EXCEPTION 'Only this team''s captain can enter these events' USING ERRCODE = '42501';
  END IF;
  IF v_fixture.status <> 'played' THEN
    RAISE EXCEPTION 'Events can be entered once the match has been played.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(v_fixture.sheet_status::text, 'draft') NOT IN ('draft', 'disputed') THEN
    RAISE EXCEPTION 'This score sheet has been submitted. Reopen it before changing anything.' USING ERRCODE = '22023';
  END IF;

  IF p_kind NOT IN ('goal', 'own_goal', 'assist', 'yellow', 'red') THEN
    RAISE EXCEPTION 'Choose goal, own goal, assist, yellow or red.' USING ERRCODE = '22023';
  END IF;
  v_kind := p_kind::public.league_match_event_kind;

  IF p_minute IS NOT NULL AND (p_minute < 0 OR p_minute > 200) THEN
    RAISE EXCEPTION 'Minute must be a whole number from 0 to 200.' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 200 THEN
    RAISE EXCEPTION 'Note must be 200 characters or fewer.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.league_fixture_squads s
     WHERE s.fixture_id = p_fixture_id AND s.team_id = p_team_id AND s.user_id = p_player_id
  ) THEN
    RAISE EXCEPTION 'Player is not in this match squad' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.league_match_events (fixture_id, team_id, user_id, kind, minute, note, created_by)
  VALUES (p_fixture_id, p_team_id, p_player_id, v_kind, p_minute, v_note, v_actor)
  RETURNING id INTO v_id;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor, v_actor_email, 'league_match_event.captain_add', 'league_match_event', v_id::text,
    jsonb_build_object(
      'fixture_id', p_fixture_id, 'team_id', p_team_id, 'user_id', p_player_id,
      'kind', v_kind, 'minute', p_minute
    )
  );

  RETURN v_id;
END
$$;

-- ---------------------------------------------------------------------------
-- 2) captain_remove_league_match_event: the captain of the event's team removes that one event.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.captain_remove_league_match_event(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_actor_email text;
  v_event public.league_match_events%ROWTYPE;
  v_fixture public.league_fixtures%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to change match events' USING ERRCODE = '42501';
  END IF;
  IF p_event_id IS NULL THEN
    RAISE EXCEPTION 'Event is required' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_event FROM public.league_match_events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_league_team_captain(v_event.team_id, v_actor) THEN
    RAISE EXCEPTION 'Only this team''s captain can remove these events' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_fixture FROM public.league_fixtures WHERE id = v_event.fixture_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_fixture.status <> 'played' THEN
    RAISE EXCEPTION 'Events can be entered once the match has been played.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(v_fixture.sheet_status::text, 'draft') NOT IN ('draft', 'disputed') THEN
    RAISE EXCEPTION 'This score sheet has been submitted. Reopen it before changing anything.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.league_match_events WHERE id = p_event_id;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor, v_actor_email, 'league_match_event.captain_remove', 'league_match_event', p_event_id::text,
    jsonb_build_object(
      'fixture_id', v_event.fixture_id, 'team_id', v_event.team_id, 'user_id', v_event.user_id,
      'kind', v_event.kind, 'minute', v_event.minute
    )
  );
END
$$;

-- ---------------------------------------------------------------------------
-- 3) Grants: no PUBLIC, no anon. Signed-in captains only.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.captain_add_league_match_event(uuid, uuid, uuid, text, integer, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.captain_remove_league_match_event(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.captain_add_league_match_event(uuid, uuid, uuid, text, integer, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.captain_remove_league_match_event(uuid) TO authenticated;
