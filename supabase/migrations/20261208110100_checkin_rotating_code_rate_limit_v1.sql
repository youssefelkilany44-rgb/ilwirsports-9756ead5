-- Security hardening: rate-limit rotating check-in code guesses.
--
-- Finding (Lovable security panel): any signed-in participant can fake
-- attendance by guessing a session's short rotating code. The code is a
-- 6-char HMAC output per 15-second step and invalid attempts previously left
-- no trace, so guessing was unlimited.
--
-- Fix: cap invalid attempts at 10 per player per session per 10 minutes and
-- record each invalid attempt as a rejected attendance proof (consistent
-- with how evaluated rejects are already logged).

CREATE OR REPLACE FUNCTION public.checkin_with_rotating_code(
  _session_id uuid,
  _code text,
  _geo jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_sess    public.sessions%ROWTYPE;
  v_part    public.session_participants%ROWTYPE;
  v_secret  bytea;
  v_step    bigint;
  v_code_t  text;
  v_code_p  text;
  v_eval    jsonb;
  v_decision text;
  v_confidence integer;
  v_reasons text[];
  v_device_hash text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sess FROM public.sessions WHERE id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_sess.status = 'cancelled' THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_part
    FROM public.session_participants
   WHERE session_id = _session_id AND user_id = v_actor
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
  END IF;
  IF v_part.status <> 'joined' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Single consume per user per session (rotating-code path only).
  IF EXISTS (
    SELECT 1 FROM public.attendance_proofs
     WHERE session_id = _session_id AND user_id = v_actor
       AND kind = 'self_rotating_code'
       AND decision IN ('accept', 'review')
  ) THEN
    RETURN jsonb_build_object(
      'decision', 'review', 'confidence', 100,
      'reasons', jsonb_build_array('already_checked_in'));
  END IF;

  -- Rate limit invalid code guesses per player per session.
  IF (SELECT count(*) FROM public.attendance_proofs
      WHERE session_id = _session_id AND user_id = v_actor
        AND kind = 'self_rotating_code' AND decision = 'reject'
        AND created_at > now() - interval '10 minutes') >= 10 THEN
    RETURN jsonb_build_object(
      'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('rate_limited'));
  END IF;

  SELECT secret INTO v_secret FROM public.session_checkin_secrets WHERE session_id = _session_id;
  IF v_secret IS NULL THEN
    RETURN jsonb_build_object(
      'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('invalid_code'));
  END IF;

  v_step := floor(extract(epoch FROM now()) / 15)::bigint;
  v_code_t := upper(substr(encode(extensions.hmac(
    convert_to(_session_id::text || ':' || v_step::text, 'utf8'), v_secret, 'sha256'), 'hex'), 1, 6));
  v_code_p := upper(substr(encode(extensions.hmac(
    convert_to(_session_id::text || ':' || (v_step - 1)::text, 'utf8'), v_secret, 'sha256'), 'hex'), 1, 6));

  IF _code IS NULL OR (upper(_code) <> v_code_t AND upper(_code) <> v_code_p) THEN
    INSERT INTO public.attendance_proofs
      (session_id, user_id, kind, scanner_id, decision, confidence, reasons)
    VALUES (
      _session_id, v_actor, 'self_rotating_code', v_actor, 'reject', 0,
      jsonb_build_array('invalid_code'));
    RETURN jsonb_build_object(
      'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('invalid_code'));
  END IF;

  SELECT device_hash INTO v_device_hash
    FROM public.attendance_presence
   WHERE session_id = _session_id AND user_id = v_actor
   ORDER BY created_at DESC
   LIMIT 1;

  v_eval := public.attendance_evaluate(_session_id, v_actor, _geo, v_device_hash);
  v_decision := v_eval ->> 'decision';
  v_confidence := (v_eval ->> 'confidence')::integer;
  v_reasons := ARRAY(SELECT jsonb_array_elements_text(v_eval -> 'reasons'));

  INSERT INTO public.attendance_proofs
    (session_id, user_id, kind, scanner_id, decision, confidence,
     distance_m, accuracy_m, pair_distance_m, geo_result, device_hash, reasons, signals)
  VALUES (
    _session_id, v_actor, 'self_rotating_code', v_actor, v_decision, v_confidence,
    NULLIF(v_eval ->> 'distance_m', '')::integer,
    NULLIF(v_eval ->> 'accuracy_m', '')::integer,
    NULLIF(v_eval ->> 'pair_distance_m', '')::integer,
    v_eval ->> 'geo_result', v_device_hash, v_reasons,
    COALESCE(v_eval -> 'signals', '{}'::jsonb));

  -- An ACCEPT is attendance. Stamp the participant through the same authorised
  -- boundary the host-scan path uses, so the existing XP trigger
  -- (xp_on_participant_change) keeps awarding session_attended off the ONE
  -- canonical attended_at stamp, and every roster/recap that reads
  -- session_participants agrees with the proof. review/reject never stamp.
  IF v_decision = 'accept' THEN
    PERFORM set_config('ilwir.attendance_stamp_authorized', 'on', true);
    UPDATE public.session_participants
       SET status = 'attended'::public.participant_status, attended_at = now()
     WHERE id = v_part.id;
    PERFORM set_config('ilwir.attendance_stamp_authorized', 'off', true);

    INSERT INTO public.attendance_audit_log(
      session_id, participant_id, actor_id,
      action, previous_status, new_status, note, source
    ) VALUES (
      _session_id, v_part.id, v_actor,
      'qr_verified', v_part.status::text, 'attended',
      'rotating_code', 'self_qr'
    );
  END IF;

  RETURN jsonb_build_object(
    'decision', v_decision,
    'confidence', v_confidence,
    'reasons', to_jsonb(v_reasons),
    'changed', (v_decision = 'accept'));
END;
$$;

REVOKE ALL ON FUNCTION public.checkin_with_rotating_code(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkin_with_rotating_code(uuid, text, jsonb) TO authenticated;
