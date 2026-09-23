-- ============================================================================
-- P1-3: close the self-minted challenge forgery path (FORWARD-ONLY repair).
--
-- NOTE ON SCOPE: this file re-issues mint/consume/get_session_qr_token with
-- the authority fixes. It ALSO carries two table-qualification fixes in the
-- mint body (rate-limit SELECT + prune DELETE) that the committed 20260918
-- file lacks: under plpgsql's RETURNING-INTO-record scope the bare column
-- names bind ambiguously (proven: `column reference "expires_at" is
-- ambiguous` on a real engine, which aborts EVERY mint). Those two hunks
-- are a liveness repair bundled here because without them no challenge can
-- be minted at all; they change no authority semantics.
--
-- FINDINGS (all reproduced from the committed migration bodies)
--   (a) mint lets an ATTENDED participant mint fresh challenges forever, and
--       consume's already-attended branch returns ok BEFORE the unlock gate:
--       a payer whose payment is later rejected keeps mint->consume->attended
--       with no valid entitlement. Fix: mint refuses 'attended'; consume runs
--       the unlock gate BEFORE the early return, so a locked participant can
--       never read ok from a stale credential.
--   (b) mint has NO time window: a joined participant of a FUTURE session
--       (starts next month) mints a live credential now; a joined row on an
--       ENDED session (status row never flipped to completed) mints too.
--       checkin_with_qr_self HAS the window (start_at-30m .. end+6h); the
--       challenge path must match it. Fix: mint enforces the same window
--       (v_now >= start_at - 30m AND v_now <= end), consume re-checks started
--       (v_now >= start_at - 30m) so a pre-minted credential cannot fire
--       before the window opens.
--   (c) consume host_scan accepts ONLY host_id/admin while the app contract
--       (isAuthorizedScanner: host OR active co-host with check_in) allows
--       co-hosts to scan — every co-host camera scan fails not_host, and the
--       scan page itself is host-gated so co-hosts have no scanner at all.
--       Fix: consume accepts an ACTIVE co-host (session_co_hosts row with
--       revoked_at IS NULL) in host_scan mode; get_session_qr_token keeps the
--       same co-host rule so possession and scanning agree. Admin stays
--       explicit in both. The scan page gate is widened host->scanner in app
--       code (separate file change, same pass).
--   (d) NULL-mode: the RPC already whitelists ('host_scan','self'), but the
--       whitelist used NOT IN — NULL slips to invalid_mode (safe) only by
--       accident of three-valued logic. Fix: explicit IS NULL rejection with
--       a named code so the invariant is intentional, not incidental.
--
-- WHAT THIS DOES NOT CHANGE
--   * No table touched, no RLS touched, no grants touched.
--   * Self mode still exists: the product's QR pass IS a self-presented
--     credential. The independent authority is the challenge nonce itself —
--     256-bit, 60s TTL, hash-persisted, single-use — plus the unlock gate
--     (paid/unlocked participation) and the time window. Minting is not
--     forging: without the nonce nobody can consume, and the nonce is never
--     derivable from a UUID.
--   * checkin_with_qr_self (token path) already has the window; untouched.
--   * xp_on_participant_change already keys on the canonical attended_at
--     stamp; untouched.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Mint: attended rows cannot mint; session must be inside the check-in
--    window (start_at - 30m .. COALESCE(end_at, start_at + 6h)).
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
  v_start timestamptz;
  v_end   timestamptz;
  v_now   timestamptz := now();
  v_recent int;
  v_nonce  text;
  v_exp    timestamptz;
  v_row    public.attendance_qr_challenges%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT status::text, start_at,
         COALESCE(end_at, start_at + interval '6 hours')
    INTO v_state, v_start, v_end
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
  -- P1-3(b): the check-in window. A future session (or an ended row whose
  -- status was never flipped) mints nothing.
  IF v_start IS NULL OR v_now < v_start - interval '30 minutes' OR v_now > v_end THEN
    RAISE EXCEPTION 'checkin_window_closed' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_part
    FROM public.session_participants
   WHERE session_id = _session_id AND user_id = v_actor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
  END IF;
  -- P1-3(a): only live joiners may hold a scannable credential. Attended rows
  -- already proved presence; a fresh challenge for them is pure replay fuel.
  IF v_part.status <> 'joined' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Rate limit: max 6 challenges / minute / user / session.
  -- (Table-qualified: the INSERT below RETURNs the row into v_row, so bare
  -- names would bind ambiguously against the plpgsql record fields.)
  SELECT count(*) INTO v_recent
    FROM public.attendance_qr_challenges
   WHERE attendance_qr_challenges.session_id = _session_id
     AND attendance_qr_challenges.user_id = v_actor
     AND attendance_qr_challenges.created_at > v_now - interval '1 minute';
  IF v_recent >= 6 THEN
    RAISE EXCEPTION 'challenge_rate_limited' USING ERRCODE = '22023';
  END IF;

  v_nonce := encode(extensions.gen_random_bytes(32), 'hex');
  v_exp := v_now + interval '60 seconds';
  INSERT INTO public.attendance_qr_challenges
    (session_id, participant_id, user_id, nonce_hash, expires_at)
  VALUES (
    _session_id, v_part.id, v_actor,
    encode(extensions.digest(v_nonce, 'sha256'), 'hex'),
    v_exp
  )
  RETURNING * INTO v_row;
  -- Opportunistic prune of expired rows (keeps the table small; never blocks).
  -- (Table-qualified for the same RETURNING-scope reason as above.)
  DELETE FROM public.attendance_qr_challenges
   WHERE attendance_qr_challenges.expires_at < v_now - interval '1 hour';
  RETURN QUERY SELECT v_row.id, v_nonce, v_exp;
END;
$$;

REVOKE ALL ON FUNCTION public.mint_attendance_challenge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mint_attendance_challenge(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Consume: explicit NULL-mode rejection; unlock gate before the
--    already-attended early return; pre-window start refused; active co-hosts
--    accepted in host_scan mode (matches the app's isAuthorizedScanner).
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
  -- P1-3(d): NULL mode is refused explicitly, not by three-valued accident.
  IF _mode IS NULL THEN
    RAISE EXCEPTION 'invalid_mode_null' USING ERRCODE = '22023';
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
  -- P1-3(b): a credential minted inside the window cannot fire before the
  -- window opens (mint and consume both enforce the start edge).
  IF v_sess.start_at IS NOT NULL AND v_now < v_sess.start_at - interval '30 minutes' THEN
    RAISE EXCEPTION 'checkin_window_closed' USING ERRCODE = '22023';
  END IF;

  -- Authority by mode.
  IF _mode = 'host_scan' THEN
    -- P1-3(c): host, active co-host, or admin. The co-host rule matches the
    -- app's isAuthorizedScanner (active session_co_hosts row, revoked_at
    -- NULL) so camera scans and scanner access agree.
    IF v_sess.host_id = v_actor OR public.has_role(v_actor, 'admin') THEN
      v_is_host := true;
    ELSIF EXISTS (
      SELECT 1 FROM public.session_co_hosts
       WHERE session_id = v_ch.session_id
         AND user_id = v_actor
         AND revoked_at IS NULL
    ) THEN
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

  -- P1-3(a): the unlock gate runs BEFORE the already-attended early return.
  -- A locked participant (unpaid, blocked, removed) reads not_unlocked even
  -- when the credential is otherwise valid — the stamp below already had
  -- this, but the early return leaked ok to locked rows.
  -- (Column-qualified: the SELECT-list function call would otherwise bind
  -- the output column name ambiguously against the plpgsql variable scope.)
  IF NOT (SELECT public.is_session_unlocked(v_ch.session_id, v_part.user_id)) THEN
    RAISE EXCEPTION 'not_unlocked' USING ERRCODE = '22023';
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
-- 3. get_session_qr_token: same co-host rule as consume, so possession and
--    scanning agree. Host, ACTIVE co-host, unlocked participant, or admin.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_session_qr_token(_session_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _t text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  -- Only the host, an ACTIVE co-host, an admin, or a participant who is
  -- already unlocked may read the token — the same authority that governs
  -- the camera-scan surface (consume host_scan above).
  IF NOT public.is_session_host(_session_id, auth.uid())
     AND NOT public.is_session_unlocked(_session_id, auth.uid())
     AND NOT public.has_role(auth.uid(), 'admin'::public.app_role)
     AND NOT EXISTS (
       SELECT 1 FROM public.session_co_hosts
        WHERE session_id = _session_id
          AND user_id = auth.uid()
          AND revoked_at IS NULL
     )
  THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT qr_token INTO _t FROM public.sessions WHERE id = _session_id;
  RETURN _t;
END $$;

REVOKE ALL ON FUNCTION public.get_session_qr_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_session_qr_token(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- POST-APPLY VERIFICATION (each SHOULD raise the named code):
--   mint on a future session (start_at +2d, joined row) -> checkin_window_closed
--   mint on an attended row                              -> invalid_status_transition
--   consume(_cid,_nonce,NULL)                            -> invalid_mode_null
--   host_scan consume by an active co-host               -> ok=true
--   host_scan consume by a revoked co-host               -> not_host
--   consume on a locked (unpaid) participant row         -> not_unlocked
-- ---------------------------------------------------------------------------
