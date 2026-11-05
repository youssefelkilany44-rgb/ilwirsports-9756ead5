-- 028 R028-49 follow-up: make canonical lineup capacity authoritative at the
-- database boundary while preserving unchanged/disabled legacy rows.
--
-- The previous migration added an atomic RPC but trusted a caller-supplied
-- capacity (1..999) and the older RPC could still save enabled, non-canonical
-- position keys without updating sessions.capacity. This migration keeps both
-- public signatures and grants, validates enabled lineups against the shared
-- formation catalogue, and guards only actual capacity changes on UPDATE.

BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public._session_lineup_capacity(
  p_sport_name text,
  p_play_format text,
  p_team_count integer,
  p_formation text,
  p_position_limits jsonb
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_slots text[];
  v_bench integer;
  v_capacity integer;
BEGIN
  IF p_team_count IS NULL OR p_team_count NOT BETWEEN 2 AND 4 THEN
    RAISE EXCEPTION 'INVALID_TEAM_COUNT' USING ERRCODE = 'P0001';
  END IF;

  v_slots := CASE
    WHEN p_sport_name = 'Football' AND p_play_format = '11v11' AND p_formation = '4-3-3'
      THEN ARRAY['GK','LB','CB','CB2','RB','CM','CM2','CM3','LW','ST','RW']::text[]
    WHEN p_sport_name = 'Football' AND p_play_format = '11v11' AND p_formation = '4-4-2'
      THEN ARRAY['GK','LB','CB','CB2','RB','LM','CM','CM2','RM','ST','ST2']::text[]
    WHEN p_sport_name = 'Football' AND p_play_format = '11v11' AND p_formation = '3-5-2'
      THEN ARRAY['GK','CB','CB2','CB3','LWB','CM','CM2','CM3','RWB','ST','ST2']::text[]
    WHEN p_sport_name = 'Football' AND p_play_format = '9v9' AND p_formation = '3-3-2'
      THEN ARRAY['GK','LB','CB','RB','LM','CM','RM','ST','ST2']::text[]
    WHEN p_sport_name = 'Football' AND p_play_format = '7v7' AND p_formation = '2-3-1'
      THEN ARRAY['GK','LB','RB','LM','CM','RM','ST']::text[]
    WHEN p_sport_name = 'Football' AND p_play_format = '5v5' AND p_formation = '1-2-1'
      THEN ARRAY['GK','CB','LW','RW','ST']::text[]
    WHEN p_sport_name = 'Futsal' AND p_play_format = '4v4' AND p_formation = '2-1'
      THEN ARRAY['GK','ALA','ALA2','PIVO']::text[]
    WHEN p_sport_name = 'Futsal' AND p_play_format = '5v5' AND p_formation = '1-2-1'
      THEN ARRAY['GK','FIXO','ALA','ALA2','PIVO']::text[]
    WHEN p_sport_name = 'Futsal' AND p_play_format = '6v6' AND p_formation = '2-2-1'
      THEN ARRAY['GK','FIXO','FIXO2','ALA','ALA2','PIVO']::text[]
    ELSE NULL
  END;

  IF v_slots IS NULL THEN
    RAISE EXCEPTION 'INVALID_FORMATION' USING ERRCODE = 'P0001';
  END IF;
  IF p_position_limits IS NULL OR jsonb_typeof(p_position_limits) <> 'object'
     OR (p_position_limits ? 'SUB') IS NOT TRUE
     OR p_position_limits ->> 'SUB' IS NULL
     OR p_position_limits ->> 'SUB' !~ '^(0|[1-9][0-9]?)$'
     OR (SELECT count(*) FROM jsonb_object_keys(p_position_limits)) <> cardinality(v_slots) + 1
     OR EXISTS (
       SELECT 1
         FROM unnest(v_slots) AS slot(key)
        WHERE p_position_limits ->> slot.key IS DISTINCT FROM '1'
     ) THEN
    RAISE EXCEPTION 'INVALID_LIMITS' USING ERRCODE = 'P0001';
  END IF;

  v_bench := (p_position_limits ->> 'SUB')::integer;
  v_capacity := (cardinality(v_slots) + v_bench) * p_team_count;
  IF v_capacity < 2 OR v_capacity > 200 THEN
    RAISE EXCEPTION 'INVALID_CAPACITY' USING ERRCODE = 'P0001';
  END IF;
  RETURN v_capacity;
END
$$;

REVOKE ALL ON FUNCTION public._session_lineup_capacity(text, text, integer, text, jsonb)
  FROM PUBLIC, anon, authenticated;

-- A raw authenticated sessions UPDATE cannot move capacity away from an
-- enabled canonical lineup. Unchanged capacity, disabled/no lineup, INSERTs,
-- unrelated updates, and pre-existing mismatches remain allowed.
CREATE OR REPLACE FUNCTION public.guard_session_lineup_capacity_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_enabled boolean;
  v_team_count integer;
  v_formation text;
  v_limits jsonb;
  v_sport_name text;
  v_expected integer;
  v_occupied integer;
BEGIN
  IF OLD.capacity IS NOT DISTINCT FROM NEW.capacity THEN
    RETURN NEW;
  END IF;

  IF NEW.capacity IS NULL OR NEW.capacity < 2 OR NEW.capacity > 200 THEN
    RAISE EXCEPTION 'INVALID_CAPACITY' USING ERRCODE = 'P0001';
  END IF;

  -- The UPDATE already owns the sessions parent row lock. Count seats after
  -- taking that lock, matching join_session's order so a raw direct UPDATE
  -- cannot race a join into an over-capacity roster.
  SELECT count(*)::integer INTO v_occupied
    FROM public.session_participants sp
   WHERE sp.session_id = OLD.id
     AND sp.status::text IN ('joined', 'attended');
  IF NEW.capacity < v_occupied THEN
    RAISE EXCEPTION 'CAPACITY_BELOW_OCCUPIED' USING ERRCODE = 'P0001';
  END IF;

  SELECT l.enabled, l.team_count, l.formation, l.position_limits
    INTO v_enabled, v_team_count, v_formation, v_limits
    FROM public.session_lineup_settings l
   WHERE l.session_id = OLD.id;
  IF NOT FOUND OR NOT v_enabled THEN
    RETURN NEW;
  END IF;

  SELECT sp.name INTO v_sport_name
    FROM public.sports sp
   WHERE sp.id = NEW.sport_id;
  BEGIN
    v_expected := public._session_lineup_capacity(
      v_sport_name, NEW.play_format, v_team_count, v_formation, v_limits
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'CAPACITY_MANAGED_BY_LINEUP' USING ERRCODE = 'P0001';
  END;

  IF NEW.capacity IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'CAPACITY_MANAGED_BY_LINEUP' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS sessions_lineup_capacity_guard ON public.sessions;
CREATE TRIGGER sessions_lineup_capacity_guard
  BEFORE UPDATE OF capacity ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_lineup_capacity_update();

-- Keep the old RPC signature. Rename its vetted host/seat implementation so
-- the wrapper can decide whether this call actually changes the lineup shape.
ALTER FUNCTION public.host_set_lineup_settings(uuid, boolean, integer, text, jsonb, jsonb)
  RENAME TO host_set_lineup_settings_pre_capacity;
REVOKE ALL ON FUNCTION public.host_set_lineup_settings_pre_capacity(uuid, boolean, integer, text, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.host_set_lineup_settings(
  p_session_id uuid,
  p_enabled boolean,
  p_team_count integer,
  p_formation text,
  p_position_limits jsonb,
  p_teams jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host uuid;
  v_status text;
  v_end timestamptz;
  v_sport_name text;
  v_play_format text;
  v_target_enabled boolean := COALESCE(p_enabled, true);
  v_had_settings boolean;
  v_old_enabled boolean;
  v_old_team_count integer;
  v_old_formation text;
  v_old_limits jsonb;
  v_shape_changed boolean;
  v_capacity integer;
  v_occupied integer;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT s.host_id, s.status::text, s.end_at, sp.name, s.play_format
    INTO v_host, v_status, v_end, v_sport_name, v_play_format
    FROM public.sessions s
    LEFT JOIN public.sports sp ON sp.id = s.sport_id
   WHERE s.id = p_session_id
     FOR UPDATE OF s;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (v_host = v_uid OR public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'NOT_HOST' USING ERRCODE = '42501';
  END IF;
  IF v_status IN ('completed', 'cancelled') OR (v_end IS NOT NULL AND v_end < now()) THEN
    RAISE EXCEPTION 'SESSION_ENDED' USING ERRCODE = 'P0001';
  END IF;

  SELECT l.enabled, l.team_count, l.formation, l.position_limits
    INTO v_old_enabled, v_old_team_count, v_old_formation, v_old_limits
    FROM public.session_lineup_settings l
   WHERE l.session_id = p_session_id
     FOR UPDATE;
  v_had_settings := FOUND;

  v_shape_changed := NOT v_had_settings
    OR v_old_enabled IS DISTINCT FROM v_target_enabled
    OR v_old_team_count IS DISTINCT FROM p_team_count
    OR v_old_formation IS DISTINCT FROM p_formation
    OR v_old_limits IS DISTINCT FROM p_position_limits;

  IF v_target_enabled AND v_shape_changed THEN
    -- This checks exact canonical slot membership, not just caller-provided
    -- key syntax, and derives capacity only for a real enabled shape change.
    v_capacity := public._session_lineup_capacity(
      v_sport_name, v_play_format, p_team_count, p_formation, p_position_limits
    );
  END IF;

  v_result := public.host_set_lineup_settings_pre_capacity(
    p_session_id, p_enabled, p_team_count, p_formation, p_position_limits, p_teams
  );

  -- Name-only saves and other unchanged config preserve a legacy capacity
  -- mismatch. Enabling or changing an enabled formation/bench synchronizes it
  -- in this same transaction; nobody is removed to make the new cap fit.
  IF v_target_enabled AND v_shape_changed THEN
    SELECT count(*)::integer INTO v_occupied
      FROM public.session_participants sp
     WHERE sp.session_id = p_session_id
       AND sp.status::text IN ('joined', 'attended');
    IF v_capacity < v_occupied THEN
      RAISE EXCEPTION 'CAPACITY_BELOW_OCCUPIED' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.sessions SET capacity = v_capacity WHERE id = p_session_id;
  END IF;

  RETURN v_result;
END
$$;

REVOKE ALL ON FUNCTION public.host_set_lineup_settings(uuid, boolean, integer, text, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.host_set_lineup_settings(uuid, boolean, integer, text, jsonb, jsonb)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.host_set_lineup_settings_with_capacity(
  p_session_id uuid,
  p_enabled boolean,
  p_team_count integer,
  p_formation text,
  p_position_limits jsonb,
  p_teams jsonb,
  p_capacity integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host uuid;
  v_status text;
  v_end timestamptz;
  v_sport_name text;
  v_play_format text;
  v_occupied integer;
  v_expected_capacity integer;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  SELECT s.host_id, s.status::text, s.end_at, sp.name, s.play_format
    INTO v_host, v_status, v_end, v_sport_name, v_play_format
    FROM public.sessions s
    LEFT JOIN public.sports sp ON sp.id = s.sport_id
   WHERE s.id = p_session_id
     FOR UPDATE OF s;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (v_host = v_uid OR public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'NOT_HOST' USING ERRCODE = '42501';
  END IF;
  IF v_status IN ('completed', 'cancelled') OR (v_end IS NOT NULL AND v_end < now()) THEN
    RAISE EXCEPTION 'SESSION_ENDED' USING ERRCODE = 'P0001';
  END IF;
  IF p_capacity IS NULL OR p_capacity < 2 OR p_capacity > 200 THEN
    RAISE EXCEPTION 'INVALID_CAPACITY' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(p_enabled, true) THEN
    v_expected_capacity := public._session_lineup_capacity(
      v_sport_name, v_play_format, p_team_count, p_formation, p_position_limits
    );
    IF p_capacity IS DISTINCT FROM v_expected_capacity THEN
      RAISE EXCEPTION 'CAPACITY_MANAGED_BY_LINEUP' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT count(*)::integer INTO v_occupied
    FROM public.session_participants sp
   WHERE sp.session_id = p_session_id
     AND sp.status::text IN ('joined', 'attended');
  IF p_capacity < v_occupied THEN
    RAISE EXCEPTION 'CAPACITY_BELOW_OCCUPIED' USING ERRCODE = 'P0001';
  END IF;

  v_result := public.host_set_lineup_settings(
    p_session_id, p_enabled, p_team_count, p_formation, p_position_limits, p_teams
  );
  UPDATE public.sessions SET capacity = p_capacity WHERE id = p_session_id;
  RETURN COALESCE(v_result, '{}'::jsonb)
         || jsonb_build_object('capacity', p_capacity, 'occupied', v_occupied);
END
$$;

REVOKE ALL ON FUNCTION public.host_set_lineup_settings_with_capacity(
  uuid, boolean, integer, text, jsonb, jsonb, integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.host_set_lineup_settings_with_capacity(
  uuid, boolean, integer, text, jsonb, jsonb, integer
) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
