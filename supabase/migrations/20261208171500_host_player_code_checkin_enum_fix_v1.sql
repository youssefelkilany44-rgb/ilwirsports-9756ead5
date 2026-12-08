-- Fix: session_status enum has no 'ended' value; comparing against it raised
-- 22P02 'invalid input value for enum' before any honest check-in error could
-- surface (host code check-in always failed with a generic toast).
-- The end_at guard on the next line already covers finished sessions.

CREATE OR REPLACE FUNCTION public.host_check_in_with_player_code(
  _session_id uuid,
  _code text,
  _confirm boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_sess   public.sessions%ROWTYPE;
  v_ch     public.attendance_qr_challenges%ROWTYPE;
  v_part   public.session_participants%ROWTYPE;
  v_prof   public.profiles%ROWTYPE;
  v_now    timestamptz := now();
  v_is_host boolean := false;
  v_eval   jsonb;
  v_decision text;
  v_confidence integer;
  v_reasons text[];
  v_device_hash text;
  v_code   text;
  v_matches int;
  v_player jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  -- Case-insensitive, spaces/punctuation stripped; alphabet is [0-9A-F].
  v_code := upper(regexp_replace(coalesce(_code, ''), '[^a-zA-Z0-9]', '', 'g'));
  IF length(v_code) <> 6 THEN
    RAISE EXCEPTION 'invalid_code_format' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sess FROM public.sessions WHERE id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_sess.status = 'cancelled' THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;
  IF v_sess.status = 'completed'
     OR (v_sess.end_at IS NOT NULL AND v_now > v_sess.end_at) THEN
    RAISE EXCEPTION 'session_ended' USING ERRCODE = '22023';
  END IF;
  IF v_sess.start_at IS NOT NULL AND v_now < v_sess.start_at - interval '30 minutes' THEN
    RAISE EXCEPTION 'checkin_window_closed' USING ERRCODE = '22023';
  END IF;

  -- Authority: same rule as consume_attendance_challenge mode 'host_scan',
  -- evaluated from the session row, not from client input.
  IF v_sess.host_id = v_actor OR public.has_role(v_actor, 'admin') THEN
    v_is_host := true;
  ELSIF EXISTS (
    SELECT 1 FROM public.session_co_hosts
     WHERE session_id = _session_id AND user_id = v_actor AND revoked_at IS NULL
  ) THEN
    v_is_host := true;
  END IF;
  IF NOT v_is_host THEN
    RAISE EXCEPTION 'not_host' USING ERRCODE = '42501';
  END IF;

  -- Lockout: 5 wrong codes in 10 minutes per scanner per session.
  IF (SELECT count(*) FROM public.attendance_proofs
      WHERE session_id = _session_id AND scanner_id = v_actor
        AND kind = 'host_player_code' AND decision = 'reject'
        AND created_at > now() - interval '10 minutes') >= 5 THEN
    RETURN jsonb_build_object(
      'found', false, 'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('rate_limited'));
  END IF;

  -- Match active challenges, accepting the previous code for a 60s grace.
  SELECT count(*) INTO v_matches
    FROM public.attendance_qr_challenges
   WHERE session_id = _session_id
     AND consumed_at IS NULL
     AND expires_at > v_now - interval '60 seconds'
     AND upper(substr(regexp_replace(id::text, '[^a-zA-Z0-9]', '', 'g'), 1, 6)) = v_code;

  IF v_matches = 0 THEN
    -- Idempotent: a code already consumed into a checked-in player reports
    -- "already checked in" with the original time and writes nothing.
    SELECT p.* INTO v_part
      FROM public.session_participants p
      JOIN public.attendance_qr_challenges c ON c.participant_id = p.id
     WHERE c.session_id = _session_id
       AND c.consumed_at IS NOT NULL
       AND upper(substr(regexp_replace(c.id::text, '[^a-zA-Z0-9]', '', 'g'), 1, 6)) = v_code
     ORDER BY c.consumed_at DESC
     LIMIT 1;
    IF FOUND AND v_part.status = 'attended' THEN
      SELECT * INTO v_prof FROM public.profiles WHERE id = v_part.user_id;
      RETURN jsonb_build_object(
        'found', true, 'changed', false,
        'participant_id', v_part.id,
        'player', jsonb_build_object(
          'display_name', v_prof.display_name,
          'username', v_prof.username,
          'avatar_url', v_prof.avatar_url),
        'checked_in_at', v_part.attended_at,
        'decision', 'review', 'confidence', 100,
        'reasons', jsonb_build_array('already_checked_in'));
    END IF;

    -- Wrong or fully expired code: record the miss for the lockout + audit.
    INSERT INTO public.attendance_proofs
      (session_id, user_id, kind, scanner_id, decision, confidence, reasons)
    SELECT _session_id, v_actor, 'host_player_code', v_actor, 'reject', 0,
      ARRAY[CASE WHEN EXISTS (
        SELECT 1 FROM public.attendance_qr_challenges c
         WHERE c.session_id = _session_id AND c.consumed_at IS NULL
           AND c.expires_at <= v_now - interval '60 seconds'
           AND upper(substr(regexp_replace(c.id::text, '[^a-zA-Z0-9]', '', 'g'), 1, 6)) = v_code
      ) THEN 'code_expired' ELSE 'code_not_found' END]::text[];
    RETURN jsonb_build_object(
      'found', false, 'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array(CASE WHEN EXISTS (
        SELECT 1 FROM public.attendance_qr_challenges c
         WHERE c.session_id = _session_id AND c.consumed_at IS NULL
           AND c.expires_at <= v_now - interval '60 seconds'
           AND upper(substr(regexp_replace(c.id::text, '[^a-zA-Z0-9]', '', 'g'), 1, 6)) = v_code
      ) THEN 'code_expired' ELSE 'code_not_found' END));
  END IF;

  IF v_matches > 1 THEN
    -- Defensive: 6-char hex collisions are ~never; never guess which player.
    INSERT INTO public.attendance_proofs
      (session_id, user_id, kind, scanner_id, decision, confidence, reasons)
    VALUES (
      _session_id, v_actor, 'host_player_code', v_actor, 'reject', 0,
      ARRAY['code_ambiguous']::text[]);
    RETURN jsonb_build_object(
      'found', false, 'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('code_ambiguous'));
  END IF;

  -- Lock the single matching challenge: concurrent consumes serialize here.
  SELECT * INTO v_ch
    FROM public.attendance_qr_challenges
   WHERE session_id = _session_id
     AND consumed_at IS NULL
     AND expires_at > v_now - interval '60 seconds'
     AND upper(substr(regexp_replace(id::text, '[^a-zA-Z0-9]', '', 'g'), 1, 6)) = v_code
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', false, 'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('code_not_found'));
  END IF;

  SELECT * INTO v_part
    FROM public.session_participants
   WHERE id = v_ch.participant_id AND session_id = v_ch.session_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = '42501';
  END IF;
  IF v_part.user_id <> v_ch.user_id THEN
    RAISE EXCEPTION 'binding_mismatch' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_prof FROM public.profiles WHERE id = v_ch.user_id;
  v_player := jsonb_build_object(
    'display_name', v_prof.display_name,
    'username', v_prof.username,
    'avatar_url', v_prof.avatar_url);

  -- Unlock gate (payment / waitlist approval) before any preview or stamp.
  IF NOT (SELECT public.is_session_unlocked(v_ch.session_id, v_part.user_id)) THEN
    RAISE EXCEPTION 'not_unlocked' USING ERRCODE = '22023';
  END IF;

  -- Already attended: report it, burn nothing twice.
  IF v_part.status = 'attended' AND v_part.attended_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'found', true, 'changed', false,
      'participant_id', v_part.id, 'player', v_player,
      'checked_in_at', v_part.attended_at,
      'decision', 'review', 'confidence', 100,
      'reasons', jsonb_build_array('already_checked_in'));
  END IF;

  -- Step 1: preview only — show the host WHO this code belongs to.
  IF NOT _confirm THEN
    RETURN jsonb_build_object(
      'found', true, 'needs_confirm', true,
      'participant_id', v_part.id, 'player', v_player,
      'decision', 'preview', 'confidence', 0,
      'reasons', '[]'::jsonb);
  END IF;

  -- Step 2: burn the credential before stamping so it can never be replayed.
  UPDATE public.attendance_qr_challenges
     SET consumed_at = v_now WHERE id = v_ch.id;

  -- Latest device hash for this user in the session (shared-device detection).
  SELECT device_hash INTO v_device_hash
    FROM public.attendance_presence
   WHERE session_id = v_ch.session_id AND user_id = v_ch.user_id
   ORDER BY created_at DESC
   LIMIT 1;

  v_eval := public.attendance_evaluate(v_ch.session_id, v_ch.user_id, NULL, v_device_hash);
  v_decision := v_eval ->> 'decision';
  v_confidence := (v_eval ->> 'confidence')::integer;
  v_reasons := ARRAY(SELECT jsonb_array_elements_text(v_eval -> 'reasons'));

  INSERT INTO public.attendance_proofs
    (session_id, user_id, kind, scanner_id, decision, confidence,
     distance_m, accuracy_m, pair_distance_m, geo_result, device_hash, reasons, signals)
  VALUES (
    v_ch.session_id, v_ch.user_id, 'host_player_code', v_actor, v_decision, v_confidence,
    NULLIF(v_eval ->> 'distance_m', '')::integer,
    NULLIF(v_eval ->> 'accuracy_m', '')::integer,
    NULLIF(v_eval ->> 'pair_distance_m', '')::integer,
    v_eval ->> 'geo_result', v_device_hash, v_reasons,
    COALESCE(v_eval -> 'signals', '{}'::jsonb));

  IF v_decision = 'accept' THEN
    PERFORM set_config('ilwir.attendance_stamp_authorized', 'on', true);
    UPDATE public.session_participants
       SET status = 'attended'::public.participant_status, attended_at = v_now
     WHERE id = v_part.id;
    PERFORM set_config('ilwir.attendance_stamp_authorized', 'off', true);

    INSERT INTO public.attendance_audit_log(
      session_id, participant_id, actor_id,
      action, previous_status, new_status, note, source
    ) VALUES (
      v_ch.session_id, v_part.id, v_actor,
      'qr_verified', v_part.status::text, 'attended',
      'host_player_code', 'manual_code'
    );
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'changed', (v_decision = 'accept'),
    'participant_id', v_part.id, 'player', v_player,
    'checked_in_at', CASE WHEN v_decision = 'accept' THEN v_now ELSE NULL END,
    'decision', v_decision,
    'confidence', v_confidence,
    'reasons', to_jsonb(v_reasons));
END;
$$;

REVOKE ALL ON FUNCTION public.host_check_in_with_player_code(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.host_check_in_with_player_code(uuid, text, boolean) TO authenticated;
