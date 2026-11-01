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

  UPDATE public.sessions SET include_host = p_include_host WHERE id = p_session_id;
  RETURN QUERY SELECT true, coalesce(v_status IN ('joined', 'attended'), false);
END $$;

REVOKE ALL ON FUNCTION public.set_session_include_host(uuid, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_session_include_host(uuid, boolean, uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
