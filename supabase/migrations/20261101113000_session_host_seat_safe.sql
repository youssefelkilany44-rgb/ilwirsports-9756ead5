-- Forward repair for 20261028110000 and 20261028130000. Apply only after the
-- guarded join and the timestamped, capacity-safe promotion RPC are present.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  v_join text;
  v_promoter text;
BEGIN
  IF to_regprocedure('public.join_session(uuid)') IS NULL
     OR to_regprocedure('public.promote_next_waitlist_player(uuid)') IS NULL THEN
    RAISE EXCEPTION 'session host seat preflight: join or promoter missing';
  END IF;
  v_join := pg_get_functiondef('public.join_session(uuid)'::regprocedure);
  v_promoter := pg_get_functiondef('public.promote_next_waitlist_player(uuid)'::regprocedure);
  IF position('ILWIR_JOIN_LIFECYCLE_GUARD_V1' IN v_join) = 0
     OR position('ilwir.join_authorized' IN v_join) = 0 THEN
    RAISE EXCEPTION 'session host seat preflight: guarded join required';
  END IF;
  IF position('FOR UPDATE SKIP LOCKED' IN v_promoter) = 0
     OR position('ORDER BY sp.joined_at ASC, sp.id ASC' IN v_promoter) = 0
     OR position('v_end_at IS NULL' IN v_promoter) = 0
     OR position('promoted_at' IN v_promoter) = 0 THEN
    RAISE EXCEPTION 'session host seat preflight: safe timestamped promoter required';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid = 'public.session_participants'::regclass
      AND t.tgfoid = 'public.promote_waitlist()'::regprocedure
      AND NOT t.tgisinternal AND t.tgenabled IN ('O', 'A')
      AND (t.tgtype::integer & 25) = 25 AND (t.tgtype::integer & 2) = 0
  ) THEN
    RAISE EXCEPTION 'session host seat preflight: active promotion trigger required';
  END IF;
END $$;

-- Existing trigger ACL and attachment stay unchanged. Direct leave paths may
-- already hold a participant row, so do not wait for a session row held by a
-- parent-first join/host operation. A retryable error rolls back that leave.
CREATE OR REPLACE FUNCTION public.promote_waitlist()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session uuid;
  v_released boolean := false;
BEGIN
  v_session := OLD.session_id;
  IF TG_OP = 'DELETE' THEN
    v_released := OLD.status IN ('joined', 'attended');
  ELSIF TG_OP = 'UPDATE' THEN
    v_released := OLD.status IN ('joined', 'attended') AND NEW.status IN ('left', 'kicked');
  END IF;
  IF NOT v_released THEN RETURN NULL; END IF;

-- Service-only transition RPCs promote explicitly so they can return the
-- actual promoted user to their callers. Authenticated callers cannot
-- suppress this trigger by setting the custom GUC themselves.
  IF pg_catalog.current_setting('ilwir.waitlist_promotion_rpc_session', true) = v_session::text
     AND auth.role() = 'service_role' THEN
    RETURN NULL;
  END IF;

  BEGIN
    PERFORM 1 FROM public.sessions WHERE id = v_session FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'SESSION_BUSY_RETRY' USING ERRCODE = '55P03';
  END;
  IF FOUND THEN
    PERFORM public.promote_next_waitlist_player(v_session);
  END IF;
  RETURN NULL;
END $$;

-- Atomically transition a participant and return the one actual waiter
-- promoted. Notification-producing callers use this boundary so the trigger
-- and caller cannot each promote when more than one seat is open. Other direct
-- status changes keep using the trigger as their single promotion authority.
CREATE OR REPLACE FUNCTION public.release_session_participant_and_promote_waitlist(
  p_session_id uuid,
  p_user_id uuid,
  p_rsvp_at timestamptz,
  p_actor_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_participant_id uuid;
  v_status public.participant_status;
  v_moderation_status text;
  v_host_id uuid;
  v_next_status public.participant_status;
  v_promoted uuid;
  v_rows integer;
  v_releases_seat boolean := false;
  v_sets_rsvp_out boolean := false;
BEGIN
  IF p_session_id IS NULL OR p_user_id IS NULL OR p_rsvp_at IS NULL OR p_action IS NULL THEN
    RAISE EXCEPTION 'SESSION_PARTICIPANT_TRANSITION_INVALID' USING ERRCODE = '22023';
  END IF;
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_action NOT IN ('self_leave', 'self_rsvp_out', 'system_rsvp_out', 'host_kick') THEN
    RAISE EXCEPTION 'SESSION_PARTICIPANT_TRANSITION_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_action IN ('self_leave', 'self_rsvp_out') AND p_actor_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'SESSION_PARTICIPANT_ACTOR_MISMATCH' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'system_rsvp_out' AND p_actor_id IS NOT NULL THEN
    RAISE EXCEPTION 'SESSION_PARTICIPANT_ACTOR_INVALID' USING ERRCODE = '42501';
  END IF;

  -- Match join_session and the host-seat RPC lock order. NOWAIT keeps a
  -- competing join/release retryable instead of waiting with a participant
  -- row held ahead of the session row.
  SELECT s.host_id INTO v_host_id
  FROM public.sessions s WHERE s.id = p_session_id FOR UPDATE NOWAIT;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('updated', false, 'status', NULL, 'promoted_user_id', NULL);
  END IF;
  IF p_action = 'host_kick' THEN
    IF p_actor_id IS NULL OR p_actor_id IS DISTINCT FROM v_host_id OR p_user_id = v_host_id THEN
      RAISE EXCEPTION 'NOT_SESSION_HOST' USING ERRCODE = '42501';
    END IF;
  ELSIF p_action = 'system_rsvp_out' THEN
    NULL;
  ELSIF p_actor_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'SESSION_PARTICIPANT_ACTOR_MISMATCH' USING ERRCODE = '42501';
  END IF;

  SELECT sp.id, sp.status, sp.moderation_status::text
    INTO v_participant_id, v_status, v_moderation_status
  FROM public.session_participants sp
  WHERE sp.session_id = p_session_id AND sp.user_id = p_user_id
  FOR UPDATE NOWAIT;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('updated', false, 'status', NULL, 'promoted_user_id', NULL);
  END IF;
  IF p_action = 'self_rsvp_out' AND coalesce(v_moderation_status, 'active') <> 'active' THEN
    RAISE EXCEPTION 'PARTICIPANT_MODERATED' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'host_kick' THEN
    IF v_status = 'attended'::public.participant_status THEN
      RAISE EXCEPTION 'ATTENDED_PARTICIPANT_CANNOT_BE_REMOVED' USING ERRCODE = 'P0001';
    END IF;
    IF v_status IN ('left', 'kicked') THEN
      RETURN jsonb_build_object('updated', false, 'status', v_status::text, 'promoted_user_id', NULL);
    END IF;
    v_next_status := 'kicked'::public.participant_status;
    v_releases_seat := v_status = 'joined'::public.participant_status;
  ELSIF p_action = 'self_leave' THEN
    IF v_status = 'attended'::public.participant_status THEN
      RAISE EXCEPTION 'ATTENDED_PARTICIPANT_CANNOT_SELF_LEAVE: Attendance is preserved. Use RSVP out to update RSVP status without removing attendance.'
        USING ERRCODE = 'P0001';
    END IF;
    IF v_status IN ('left', 'kicked') THEN
      RETURN jsonb_build_object('updated', false, 'status', v_status::text, 'promoted_user_id', NULL);
    END IF;
    v_next_status := 'left'::public.participant_status;
    v_releases_seat := v_status = 'joined'::public.participant_status;
  ELSE
    IF v_status NOT IN ('joined', 'attended') THEN
      RETURN jsonb_build_object('updated', false, 'status', v_status::text, 'promoted_user_id', NULL);
    END IF;
    v_sets_rsvp_out := true;
    IF v_status = 'joined'::public.participant_status THEN
      v_next_status := 'left'::public.participant_status;
      v_releases_seat := true;
    ELSE
      -- A QR-backed attended row remains authoritative and keeps its seat.
      v_next_status := 'attended'::public.participant_status;
    END IF;
  END IF;

  IF v_releases_seat THEN
    PERFORM pg_catalog.set_config(
      'ilwir.waitlist_promotion_rpc_session', p_session_id::text, true
    );
    IF v_sets_rsvp_out THEN
      UPDATE public.session_participants
      SET rsvp_status = 'out', rsvp_eta_min = NULL, rsvp_at = p_rsvp_at,
          status = v_next_status
      WHERE id = v_participant_id AND status = v_status;
    ELSE
      UPDATE public.session_participants
      SET status = v_next_status
      WHERE id = v_participant_id AND status = v_status;
    END IF;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    PERFORM pg_catalog.set_config('ilwir.waitlist_promotion_rpc_session', '', true);
    IF v_rows <> 1 THEN
      RETURN jsonb_build_object('updated', false, 'status', v_status::text, 'promoted_user_id', NULL);
    END IF;
    v_promoted := public.promote_next_waitlist_player(p_session_id);
  ELSIF v_sets_rsvp_out THEN
    UPDATE public.session_participants
    SET rsvp_status = 'out', rsvp_eta_min = NULL, rsvp_at = p_rsvp_at
    WHERE id = v_participant_id AND status = v_status;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 1 THEN
      RETURN jsonb_build_object('updated', false, 'status', v_status::text, 'promoted_user_id', NULL);
    END IF;
  ELSE
    UPDATE public.session_participants
    SET status = v_next_status
    WHERE id = v_participant_id AND status = v_status;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 1 THEN
      RETURN jsonb_build_object('updated', false, 'status', v_status::text, 'promoted_user_id', NULL);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'updated', true,
    'previous_status', v_status::text,
    'status', v_next_status::text,
    'promoted_user_id', v_promoted
  );
EXCEPTION WHEN lock_not_available THEN
  RAISE EXCEPTION 'SESSION_BUSY_RETRY' USING ERRCODE = '55P03';
END $$;

REVOKE ALL ON FUNCTION public.release_session_participant_and_promote_waitlist(uuid, uuid, timestamptz, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_session_participant_and_promote_waitlist(uuid, uuid, timestamptz, uuid, text) TO service_role;

-- `include_host` affects the participant capacity. Keep every raw column
-- update behind the row-locking function that also seats or unseats the host.
CREATE OR REPLACE FUNCTION public.guard_session_include_host_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.include_host IS DISTINCT FROM OLD.include_host
     AND (
       auth.role() IS DISTINCT FROM 'service_role'
       OR pg_catalog.current_setting('ilwir.include_host_rpc_session', true) IS DISTINCT FROM OLD.id::text
     ) THEN
    RAISE EXCEPTION 'SESSION_INCLUDE_HOST_RPC_REQUIRED' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.guard_session_include_host_write() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sessions_include_host_write_guard ON public.sessions;
CREATE TRIGGER sessions_include_host_write_guard
BEFORE UPDATE OF include_host ON public.sessions
FOR EACH ROW EXECUTE FUNCTION public.guard_session_include_host_write();

CREATE OR REPLACE FUNCTION public.set_session_include_host(
  p_session_id uuid, p_include_host boolean, p_actor_id uuid
)
RETURNS TABLE(changed boolean, seated boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_host uuid;
  v_prev boolean;
  v_capacity integer;
  v_session_status text;
  v_end_at timestamptz;
  v_status public.participant_status;
  v_has_row boolean;
  v_active integer;
BEGIN
  IF p_session_id IS NULL OR p_actor_id IS NULL OR p_include_host IS NULL THEN
    RAISE EXCEPTION 'SESSION_INCLUDE_HOST_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT s.host_id, coalesce(s.include_host, true), s.capacity, s.status::text, s.end_at
    INTO v_host, v_prev, v_capacity, v_session_status, v_end_at
  FROM public.sessions s WHERE s.id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_capacity IS NULL THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF v_host IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'NOT_SESSION_HOST' USING ERRCODE = '42501';
  END IF;

  SELECT sp.status INTO v_status FROM public.session_participants sp
  WHERE sp.session_id = p_session_id AND sp.user_id = v_host FOR UPDATE;
  v_has_row := FOUND;
  IF p_include_host AND v_status = 'kicked'::public.participant_status THEN
    RAISE EXCEPTION 'You were removed from this session' USING ERRCODE = 'P0001';
  END IF;
  IF v_prev = p_include_host THEN
    RETURN QUERY SELECT false, coalesce(v_status IN ('joined', 'attended'), false);
    RETURN;
  END IF;
  IF v_session_status IS NULL OR v_session_status NOT IN ('scheduled', 'live')
     OR (v_end_at IS NOT NULL AND v_end_at <= clock_timestamp()) THEN
    RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  IF p_include_host AND (NOT v_has_row OR v_status = 'left'::public.participant_status) THEN
    SELECT count(*) INTO v_active FROM public.session_participants
    WHERE session_id = p_session_id AND status IN ('joined', 'attended');
    IF v_active < v_capacity THEN
      v_status := 'joined'::public.participant_status;
    ELSE
      v_status := 'waitlist'::public.participant_status;
    END IF;
    IF v_has_row THEN
      UPDATE public.session_participants SET status = v_status
      WHERE session_id = p_session_id AND user_id = v_host;
    ELSE
      INSERT INTO public.session_participants(session_id, user_id, status)
      VALUES (p_session_id, v_host, v_status);
    END IF;
  ELSIF NOT p_include_host AND v_status IN ('joined', 'waitlist') THEN
    -- Preserve participant identity and all attendance/QR foreign keys.
    UPDATE public.session_participants SET status = 'left'::public.participant_status
    WHERE session_id = p_session_id AND user_id = v_host;
    v_status := 'left'::public.participant_status;
  END IF;

  PERFORM pg_catalog.set_config('ilwir.include_host_rpc_session', p_session_id::text, true);
  UPDATE public.sessions SET include_host = p_include_host WHERE id = p_session_id;
  PERFORM pg_catalog.set_config('ilwir.include_host_rpc_session', '', true);
  RETURN QUERY SELECT true, coalesce(v_status IN ('joined', 'attended'), false);
END $$;

REVOKE ALL ON FUNCTION public.set_session_include_host(uuid, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_session_include_host(uuid, boolean, uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
