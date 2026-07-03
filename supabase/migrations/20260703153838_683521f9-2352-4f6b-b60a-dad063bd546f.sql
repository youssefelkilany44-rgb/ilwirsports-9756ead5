
-- Atomic self QR check-in: attendance flip + audit row in one transaction.
CREATE OR REPLACE FUNCTION public.checkin_with_qr_self(
  _session_id uuid,
  _token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_session public.sessions%ROWTYPE;
  v_participant public.session_participants%ROWTYPE;
  v_now timestamptz := now();
  v_window_start timestamptz;
  v_window_end timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  -- Verify session + QR token match (equivalent to verify_session_qr_token).
  SELECT * INTO v_session
    FROM public.sessions
   WHERE id = _session_id
     AND qr_token = _token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid_qr_token' USING ERRCODE = '22023';
  END IF;

  -- Time window: 30 min before start through end (or +6h fallback).
  v_window_start := v_session.start_at - interval '30 minutes';
  v_window_end := COALESCE(v_session.end_at, v_session.start_at + interval '6 hours');
  IF v_now < v_window_start OR v_now > v_window_end THEN
    RAISE EXCEPTION 'checkin_window_closed' USING ERRCODE = '22023';
  END IF;

  -- Lock caller's own participant row.
  SELECT * INTO v_participant
    FROM public.session_participants
   WHERE session_id = _session_id
     AND user_id = v_actor
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
  END IF;

  -- Idempotent: already attended -> no audit row, no re-write.
  IF v_participant.status = 'attended' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'changed', false,
      'previous_status', v_participant.status,
      'participant_id', v_participant.id
    );
  END IF;

  -- Only promote genuine joined participants; never waitlist/left/kicked.
  IF v_participant.status <> 'joined' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  UPDATE public.session_participants
     SET status = 'attended'::public.participant_status,
         attended_at = v_now
   WHERE id = v_participant.id;

  INSERT INTO public.attendance_audit_log(
    session_id, participant_id, actor_id,
    action, previous_status, new_status,
    note, source
  ) VALUES (
    _session_id, v_participant.id, v_actor,
    'self_check_in', v_participant.status, 'attended',
    NULL, 'self_qr'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'changed', true,
    'previous_status', v_participant.status,
    'participant_id', v_participant.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.checkin_with_qr_self(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.checkin_with_qr_self(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.checkin_with_qr_self(uuid, text) TO authenticated;
