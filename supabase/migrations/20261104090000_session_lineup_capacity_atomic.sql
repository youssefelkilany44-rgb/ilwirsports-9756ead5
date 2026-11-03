-- 028 R028-49: bench/team/formation change writes the booking capacity atomically.
--
-- The host editor derives capacity from (starters + bench) x teams. Applying that
-- number with a separate PATCH would let a join land between the two writes, and a
-- plain UPDATE could silently strand joined players above the new capacity.
--
-- This wrapper locks the session row first — the same lock public.join_session
-- takes before it counts seats — then refuses any capacity below the occupied
-- seats. Nobody is evicted. The settings change is delegated to the existing
-- host_set_lineup_settings, so host/admin authority, session state, formation,
-- limits, team-count and vanished-slot rules stay in exactly one place. Both
-- writes commit or roll back together.
--
-- Occupied seats are status IN ('joined','attended'), the same predicate
-- join_session and promote_waitlist use. A seated host is a joined participant,
-- so a host seat is protected by the same count.

BEGIN;
SET LOCAL lock_timeout = '8s';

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
  v_occupied integer;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Parent-first lock order, identical to join_session and _place_lineup_spot:
  -- sessions, then session_lineup_settings. A concurrent join therefore cannot
  -- count seats between our check and our write.
  SELECT s.host_id, s.status::text, s.end_at
    INTO v_host, v_status, v_end
    FROM public.sessions s
   WHERE s.id = p_session_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (v_host = v_uid OR public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'NOT_HOST' USING ERRCODE = '42501';
  END IF;

  IF v_status IN ('completed', 'cancelled') OR (v_end IS NOT NULL AND v_end < now()) THEN
    RAISE EXCEPTION 'SESSION_ENDED' USING ERRCODE = 'P0001';
  END IF;

  IF p_capacity IS NULL OR p_capacity < 1 OR p_capacity > 999 THEN
    RAISE EXCEPTION 'INVALID_CAPACITY' USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*)::integer
    INTO v_occupied
    FROM public.session_participants sp
   WHERE sp.session_id = p_session_id
     AND sp.status::text IN ('joined', 'attended');

  -- Reducing below the people already seated would evict someone. Refuse and
  -- let the host free a seat first.
  IF p_capacity < v_occupied THEN
    RAISE EXCEPTION 'CAPACITY_BELOW_OCCUPIED' USING ERRCODE = 'P0001';
  END IF;

  -- Same transaction: the existing RPC owns every settings rule and raises on
  -- any of them, which rolls the capacity write back with it.
  v_result := public.host_set_lineup_settings(
    p_session_id,
    p_enabled,
    p_team_count,
    p_formation,
    p_position_limits,
    p_teams
  );

  UPDATE public.sessions
     SET capacity = p_capacity
   WHERE id = p_session_id;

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
