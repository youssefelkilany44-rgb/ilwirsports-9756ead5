-- Align the service-only participant release RPC with the existing verified
-- host-or-admin application boundary. Agent05 coordinates production apply.
-- Preserve the actual actor, host/attendance protections, parent-first locks,
-- atomic receipt, and the existing single promotion authority. No data rewrite.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regprocedure('public.release_session_participant_and_promote_waitlist(uuid,uuid,timestamptz,uuid,text)') IS NULL
     OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
     OR to_regprocedure('public.promote_next_waitlist_player(uuid)') IS NULL THEN
    RAISE EXCEPTION 'session host admin release preflight: canonical release, role check and promoter required';
  END IF;
END $$;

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
    -- The service caller passes its verified actor, never a substituted host.
    -- The canonical admin check includes super_admin and fails closed on NULL.
    IF p_actor_id IS NULL OR p_user_id = v_host_id
       OR (p_actor_id IS DISTINCT FROM v_host_id
           AND public.has_role(p_actor_id, 'admin'::public.app_role) IS NOT TRUE) THEN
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

-- Retain both the role claim check inside the function and service-only ACL.
REVOKE ALL ON FUNCTION public.release_session_participant_and_promote_waitlist(uuid, uuid, timestamptz, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_session_participant_and_promote_waitlist(uuid, uuid, timestamptz, uuid, text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
