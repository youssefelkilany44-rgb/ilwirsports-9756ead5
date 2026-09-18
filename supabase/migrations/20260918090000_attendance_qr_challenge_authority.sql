-- =============================================================================
-- 20260918_attendance_qr_challenge_authority.sql — server-authoritative
-- one-time QR challenges for verified attendance (P0).
-- =============================================================================
--
-- PROBLEM
--   getMyAttendancePass minted a timestamp + Math.random nonce into the QR
--   URI but persisted NOTHING. runScan parsed session + participant UUIDs,
--   discarded the t/n query string, and ALSO accepted a bare participant
--   UUID as a mutating scan credential — then stamped verified attendance on
--   host authority alone (passing the session qr_token it read server-side).
--   A host could derive/enter any participant UUID and create "verified"
--   attendance with no participant possession proof.
--
-- DESIGN (server-authoritative one-time challenges)
--   * attendance_qr_challenges: (session, participant, user)-bound rows
--     holding ONLY a SHA-256 hash of the nonce — never the raw secret.
--     NO client-readable RLS policy: mint/consume go through SECURITY
--     DEFINER RPCs; a DB read can never leak a reusable credential.
--   * mint_attendance_challenge: caller must be a JOINED participant of a
--     live session; rate-limited; returns (challenge_id, nonce, expires_at).
--     The QR payload becomes ilwir://attend/{session}/{participant}?c=&n=.
--   * consume_attendance_challenge: atomically verifies (exists, unconsumed,
--     unexpired, hash match, binding, joined status, unlock gate, live
--     session, scanner authority) then marks consumed + stamps attendance +
--     writes the audit row in ONE transaction. Every failure mode returns a
--     distinct error code; replays fail safely.
--   * Modes: 'host_scan' (scanner=auth.uid must be host/admin) and 'self'
--     (consumer must equal the challenge owner). Bare UUIDs carry no
--     challenge and can never mutate — lookup stays read-only.
--   * Emergency host override (markParticipantAttended) is untouched: it
--     flips status WITHOUT attended_at and audits source='host_override',
--     so it can never masquerade as QR-verified.
--
-- Forward-only. Leaves session_qr_nonces / session_qr_scan_attempts (legacy
-- analytics) untouched.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ---------------------------------------------------------------------------
-- 1. Challenge table — hash-only, no client reads.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance_qr_challenges (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id     uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.session_participants(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  nonce_hash     text NOT NULL,
  expires_at     timestamptz NOT NULL,
  consumed_at    timestamptz NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attendance_challenge_lookup_idx
  ON public.attendance_qr_challenges(session_id, participant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS attendance_challenge_expiry_idx
  ON public.attendance_qr_challenges(expires_at) WHERE consumed_at IS NULL;

ALTER TABLE public.attendance_qr_challenges ENABLE ROW LEVEL SECURITY;
-- Deliberately NO policy for authenticated/anon: only service_role and the
-- SECURITY DEFINER RPCs below may touch this table. A leaked DB read must
-- never yield a reusable scan credential (only hashes are stored anyway).

-- ---------------------------------------------------------------------------
-- 2. Mint — caller must be a JOINED participant of a live session.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mint_attendance_challenge(_session_id uuid)
RETURNS TABLE(challenge_id uuid, nonce text, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_part  public.session_participants%ROWTYPE;
  v_state text;
  v_recent int;
  v_nonce  text;
  v_exp    timestamptz;
  v_row    public.attendance_qr_challenges%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT status::text INTO v_state
    FROM public.sessions WHERE id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_state = 'cancelled' THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;
  IF v_state = 'completed' OR v_state = 'ended' THEN
    RAISE EXCEPTION 'session_ended' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_part
    FROM public.session_participants
   WHERE session_id = _session_id AND user_id = v_actor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
  END IF;
  -- Only confirmed joiners (or already-attended) may hold a live challenge.
  -- Waitlisted / left / kicked rows must never receive a scannable credential.
  IF v_part.status <> 'joined' AND v_part.status <> 'attended' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Rate limit: max 6 challenges / minute / user / session.
  SELECT count(*) INTO v_recent
    FROM public.attendance_qr_challenges
   WHERE session_id = _session_id AND user_id = v_actor
     AND created_at > now() - interval '1 minute';
  IF v_recent >= 6 THEN
    RAISE EXCEPTION 'challenge_rate_limited' USING ERRCODE = '22023';
  END IF;

  v_nonce := encode(extensions.gen_random_bytes(32), 'hex');
  v_exp := now() + interval '60 seconds';
  INSERT INTO public.attendance_qr_challenges
    (session_id, participant_id, user_id, nonce_hash, expires_at)
  VALUES (
    _session_id, v_part.id, v_actor,
    encode(extensions.digest(v_nonce, 'sha256'), 'hex'),
    v_exp
  )
  RETURNING * INTO v_row;
  -- Opportunistic prune of expired rows (keeps the table small; never blocks).
  DELETE FROM public.attendance_qr_challenges
   WHERE expires_at < now() - interval '1 hour';
  RETURN QUERY SELECT v_row.id, v_nonce, v_exp;
END;
$$;

REVOKE ALL ON FUNCTION public.mint_attendance_challenge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mint_attendance_challenge(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Consume + stamp — one atomic transaction. Every check-then-act pair
--    holds row locks; concurrent double scans converge to one authority
--    transition (second gets changed=false).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_attendance_challenge(
  _challenge_id uuid,
  _nonce text,
  _mode text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_ch    public.attendance_qr_challenges%ROWTYPE;
  v_sess  public.sessions%ROWTYPE;
  v_part  public.session_participants%ROWTYPE;
  v_now   timestamptz := now();
  v_is_host boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF _mode NOT IN ('host_scan', 'self') THEN
    RAISE EXCEPTION 'invalid_mode' USING ERRCODE = '22023';
  END IF;
  IF _nonce IS NULL OR length(_nonce) < 32 THEN
    RAISE EXCEPTION 'invalid_credential' USING ERRCODE = '22023';
  END IF;

  -- Lock the challenge first: concurrent consumes serialize here.
  SELECT * INTO v_ch
    FROM public.attendance_qr_challenges
   WHERE id = _challenge_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'challenge_not_found' USING ERRCODE = '22023';
  END IF;
  IF v_ch.consumed_at IS NOT NULL THEN
    RAISE EXCEPTION 'challenge_replayed' USING ERRCODE = '22023';
  END IF;
  IF v_ch.expires_at < v_now THEN
    RAISE EXCEPTION 'challenge_expired' USING ERRCODE = '22023';
  END IF;
  -- Constant-shape comparison target; 256-bit nonce space makes brute force
  -- infeasible, and a miss consumes nothing (no oracle-driven DoS).
  IF v_ch.nonce_hash <> encode(extensions.digest(_nonce, 'sha256'), 'hex') THEN
    RAISE EXCEPTION 'invalid_credential' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sess FROM public.sessions WHERE id = v_ch.session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_sess.status = 'cancelled' THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;
  IF v_sess.status = 'completed' OR v_sess.status = 'ended'
     OR (v_sess.end_at IS NOT NULL AND v_now > v_sess.end_at) THEN
    RAISE EXCEPTION 'session_ended' USING ERRCODE = '22023';
  END IF;

  -- Authority by mode.
  IF _mode = 'host_scan' THEN
    IF v_sess.host_id = v_actor OR public.has_role(v_actor, 'admin') THEN
      v_is_host := true;
    END IF;
    IF NOT v_is_host THEN
      RAISE EXCEPTION 'not_host' USING ERRCODE = '42501';
    END IF;
  ELSE
    -- Self consumption: only the challenge owner may consume their own QR.
    IF v_ch.user_id <> v_actor THEN
      RAISE EXCEPTION 'not_owner' USING ERRCODE = '42501';
    END IF;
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

  -- Mark consumed BEFORE stamping: even the already-attended path burns the
  -- credential so it can never be replayed against another row.
  UPDATE public.attendance_qr_challenges
     SET consumed_at = v_now WHERE id = v_ch.id;

  -- Idempotent: already verified stays verified, zero extra writes.
  IF v_part.status = 'attended' AND v_part.attended_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true, 'changed', false, 'participant_id', v_part.id);
  END IF;

  -- Joined-only promotion: waitlisted / left / kicked rows can hold no live
  -- challenge (mint refuses), and a status that flipped since minting must
  -- not be promoted by a stale credential.
  IF v_part.status <> 'joined' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Paid-session unlock gate: unpaid/locked participants cannot be verified.
  IF NOT public.is_session_unlocked(v_ch.session_id, v_part.user_id) THEN
    RAISE EXCEPTION 'not_unlocked' USING ERRCODE = '22023';
  END IF;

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
    CASE WHEN _mode = 'host_scan' THEN 'host_camera_scan' ELSE 'self_qr' END,
    CASE WHEN _mode = 'host_scan' THEN 'qr_scan' ELSE 'self_qr' END
  );

  RETURN jsonb_build_object(
    'ok', true, 'changed', true, 'participant_id', v_part.id);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_attendance_challenge(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_attendance_challenge(uuid, text, text)
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. attended_at write boundary: only the authorized stampers may set it.
--    Direct PostgREST writes (even by hosts) are rejected unless the
--    transaction-local flag was raised by a stamper RPC above. Emergency
--    host override keeps flipping `status` with a NULL stamp, which reads
--    as host-attested, never QR-verified.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_session_participant_attended_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.attended_at IS DISTINCT FROM OLD.attended_at THEN
    IF current_setting('ilwir.attendance_stamp_authorized', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'participant_protected_fields' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_participant_attended_at
  ON public.session_participants;
CREATE TRIGGER trg_guard_participant_attended_at
  BEFORE UPDATE OF attended_at ON public.session_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_participant_attended_at();

-- The two stamp RPCs set the flag around their write; the legacy
-- stamp_verified_attendance_by_host already does (migration 20260914210000).
-- checkin_with_qr_self (token-based self path) writes attended_at directly,
-- so re-issue it here with the flag wrapped around its stamp — byte-identical
-- semantics, now boundary-compliant. (Its token secrecy rests on the pending
-- sessions.qr_token RLS revoke; host scans MUST use challenges regardless.)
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

  SELECT * INTO v_session
    FROM public.sessions
   WHERE id = _session_id
     AND qr_token = _token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid_qr_token' USING ERRCODE = '22023';
  END IF;

  v_window_start := v_session.start_at - interval '30 minutes';
  v_window_end := COALESCE(v_session.end_at, v_session.start_at + interval '6 hours');
  IF v_now < v_window_start OR v_now > v_window_end THEN
    RAISE EXCEPTION 'checkin_window_closed' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_participant
    FROM public.session_participants
   WHERE session_id = _session_id
     AND user_id = v_actor
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
  END IF;

  IF v_participant.status = 'attended' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'changed', false,
      'previous_status', v_participant.status,
      'participant_id', v_participant.id
    );
  END IF;

  IF v_participant.status <> 'joined' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('ilwir.attendance_stamp_authorized', 'on', true);
  UPDATE public.session_participants
     SET status = 'attended'::public.participant_status,
         attended_at = v_now
   WHERE id = v_participant.id;
  PERFORM set_config('ilwir.attendance_stamp_authorized', 'off', true);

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

REVOKE ALL ON FUNCTION public.checkin_with_qr_self(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkin_with_qr_self(uuid, text) TO authenticated;
