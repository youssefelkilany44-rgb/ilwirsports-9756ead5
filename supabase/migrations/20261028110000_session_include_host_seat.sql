-- 022 T291 / spec 007 T027 (FR-013) — flipping `include_host` must move the
-- participant count by exactly one.
--
-- Before this function the flip only wrote an audit line: the host row was
-- seated at creation when `include_host` was true, and never seated or removed
-- afterwards. So `get_session_occupancy` (which counts persisted joined/attended
-- rows) did not move at all, and the host page kept saying "Host counts in
-- squad" while the count disagreed.
--
-- The flip is one transaction under the session row lock. Attendance is never
-- deleted: an `attended` row is a historical fact, so only a `joined` row is
-- removed when the host stops counting.
--
-- Applied only by the coordinator with the other pending migrations.

CREATE OR REPLACE FUNCTION public.set_session_include_host(
  p_session_id uuid,
  p_include_host boolean,
  p_actor_id uuid
)
RETURNS TABLE(changed boolean, seated boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_host uuid;
  v_prev boolean;
  v_status public.participant_status;
BEGIN
  IF p_session_id IS NULL OR p_actor_id IS NULL OR p_include_host IS NULL THEN
    RAISE EXCEPTION 'SESSION_INCLUDE_HOST_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT s.host_id, coalesce(s.include_host, true)
    INTO v_host, v_prev
  FROM public.sessions s
  WHERE s.id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_host IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'NOT_SESSION_HOST' USING ERRCODE = '42501';
  END IF;

  -- A repeat flip is a no-op, so the count never drifts on a double tap.
  IF v_prev = p_include_host THEN
    RETURN QUERY SELECT false, false;
    RETURN;
  END IF;

  UPDATE public.sessions
     SET include_host = p_include_host
   WHERE id = p_session_id;

  IF p_include_host THEN
    SELECT sp.status
      INTO v_status
    FROM public.session_participants sp
    WHERE sp.session_id = p_session_id
      AND sp.user_id = v_host
    FOR UPDATE;

    IF NOT FOUND THEN
      INSERT INTO public.session_participants(session_id, user_id, status)
      VALUES (p_session_id, v_host, 'joined'::public.participant_status);
    ELSIF v_status IN (
      'left'::public.participant_status,
      'kicked'::public.participant_status,
      'waitlist'::public.participant_status
    ) THEN
      UPDATE public.session_participants
         SET status = 'joined'::public.participant_status
       WHERE session_id = p_session_id
         AND user_id = v_host;
    END IF;
  ELSE
    DELETE FROM public.session_participants
     WHERE session_id = p_session_id
       AND user_id = v_host
       AND status = 'joined'::public.participant_status;
  END IF;

  RETURN QUERY SELECT true, p_include_host;
END;
$$;

REVOKE ALL ON FUNCTION public.set_session_include_host(uuid, boolean, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_session_include_host(uuid, boolean, uuid)
  TO service_role;

COMMENT ON FUNCTION public.set_session_include_host(uuid, boolean, uuid) IS
  'Host-only, service-role executed. Flips sessions.include_host and seats or unseats the host participant row in the same transaction; never deletes an attended row.';

NOTIFY pgrst, 'reload schema';
