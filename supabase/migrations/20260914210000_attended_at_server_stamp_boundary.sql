-- ============================================================================
-- TRUST BOUNDARY — `attended_at` becomes a server-stamped verification mark
--
-- STATUS: PENDING OWNER APPLY. Live evidence + rationale in
-- reports/session4/LIVE_FINDINGS.md (F-02).
--
-- PROBLEM
--   `session_participants.attended_at` is the canonical QR-verified attendance
--   stamp. It is the difference between "verified" and "host_attested" in
--   src/lib/sessions/attendance-verification.ts, and (once
--   20260914090000_attendance_verified_xp_NOT_APPLIED.sql lands) the exact
--   condition that gates the +40 `session_attended` XP award.
--
--   Its write authority is currently asymmetric:
--
--     * participant self-update -> correctly REFUSED.
--       guard_session_participant_update() rejects attended_at as a protected
--       field. Live-verified 2026-09-14: PATCH attended_at returns 403
--       `participant_protected_fields` and the row is unchanged. GOOD.
--
--     * host update -> ALLOWED, unrestricted.
--       The same guard does `IF is_session_host(...) THEN RETURN NEW;` before
--       any field check, and "participants update own or host" RLS lets a host
--       UPDATE every column. A host can therefore set attended_at directly over
--       PostgREST and mint the exact byte pattern every downstream surface reads
--       as "QR-verified", with no QR evidence, no audit row, and no token.
--
--   So the verified stamp and the emergency host override share one authority,
--   and the stamp is the weaker half. (Ordering note: this is abuse of already-
--   held host authority, not privilege escalation.)
--
-- DESIGN — the smallest robust boundary
--   1. One SECURITY DEFINER pair becomes the ONLY writer of `attended_at`.
--   2. Those functions verify QR possession (matching `sessions.qr_token`)
--      themselves, inside the trusted operation, where auth.uid() cannot be
--      spoofed — instead of assuming an upstream caller already checked.
--   3. The guard rejects any attended_at change that is not made by an
--      authorized stamper (transaction-local flag, unforgeable from PostgREST).
--   4. Host emergency recovery still works: hosts may flip `status`, and the
--      resulting attended row keeps a NULL stamp, which attendanceProvenance()
--      already reports as "host_attested". No product behaviour regresses.
--
--   No new table, no new column, no new concept. One existing column moves
--   behind one existing authority.
--
-- DEPENDENCY / ORDER
--   Apply AFTER 20260914090000_attendance_verified_xp_NOT_APPLIED.sql — that
--   trigger reads `attended_at IS NOT NULL` as its "verified" condition, which
--   is precisely the invariant this file makes trustworthy.
--
-- ROLLBACK
--   DROP FUNCTION public.stamp_verified_attendance(uuid, text);
--   DROP FUNCTION public.stamp_verified_attendance_by_host(uuid, uuid, text);
--   then restore the guard body from supabase/migrations/20260818013401_….sql.
-- ============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Authorized writer — self check-in (participant stamps their own row).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.stamp_verified_attendance(
  _session_id uuid,
  _token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor      uuid := auth.uid();
  v_session    public.sessions%ROWTYPE;
  v_participant public.session_participants%ROWTYPE;
  v_now        timestamptz := now();
  v_window_start timestamptz;
  v_window_end   timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  -- Possession proof. This is what makes the stamp *verified* rather than
  -- merely asserted by whoever happens to hold write access.
  SELECT * INTO v_session
    FROM public.sessions
   WHERE id = _session_id
     AND qr_token = _token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid_qr_token' USING ERRCODE = '22023';
  END IF;

  -- Hosts use the scan path; this one stamps only the caller's own row.
  IF v_session.host_id = v_actor THEN
    RAISE EXCEPTION 'host_uses_scan_path' USING ERRCODE = '0A000';
  END IF;

  IF v_session.status = 'cancelled'::public.session_status THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;

  v_window_start := v_session.start_at - interval '30 minutes';
  v_window_end   := COALESCE(v_session.end_at, v_session.start_at + interval '6 hours');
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

  -- Idempotent: an already-verified row is a no-op.
  IF v_participant.status = 'attended'::public.participant_status
     AND v_participant.attended_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true, 'changed', false,
      'participant_id', v_participant.id,
      'provenance', 'verified'
    );
  END IF;

  -- Only genuine joined participants promote; never waitlist/left/kicked.
  IF v_participant.status <> 'joined'::public.participant_status THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Authorize this transaction's stamp write. Transaction-local (is_local=true),
  -- so it cannot leak across requests and cannot be set by a PostgREST caller:
  -- `set_config` runs inside this SECURITY DEFINER body.
  PERFORM set_config('ilwir.attendance_stamp_authorized', 'on', true);

  UPDATE public.session_participants
     SET status      = 'attended'::public.participant_status,
         attended_at = v_now
   WHERE id = v_participant.id;

  PERFORM set_config('ilwir.attendance_stamp_authorized', 'off', true);

  INSERT INTO public.attendance_audit_log(
    session_id, participant_id, actor_id,
    action, previous_status, new_status, note, source
  ) VALUES (
    _session_id, v_participant.id, v_actor,
    'self_check_in', v_participant.status, 'attended', NULL, 'self_qr'
  );

  RETURN jsonb_build_object(
    'ok', true, 'changed', true,
    'participant_id', v_participant.id,
    'provenance', 'verified'
  );
END $$;

REVOKE ALL ON FUNCTION public.stamp_verified_attendance(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stamp_verified_attendance(uuid, text) TO authenticated;

COMMENT ON FUNCTION public.stamp_verified_attendance(uuid, text) IS
  'Authorized writer of session_participants.attended_at for a participant''s own row. Requires possession of the session qr_token plus an open check-in window.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Authorized writer — host camera scan (stamps any participant of the session).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.stamp_verified_attendance_by_host(
  _session_id uuid,
  _participant_id uuid,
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

  IF v_session.host_id <> v_actor
     AND NOT public.has_role(v_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'not_host' USING ERRCODE = '42501';
  END IF;

  IF v_session.status = 'cancelled'::public.session_status THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;

  v_window_end := COALESCE(v_session.end_at, v_session.start_at + interval '6 hours');
  IF v_now > v_window_end OR v_session.status = 'completed'::public.session_status THEN
    RAISE EXCEPTION 'session_ended' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_participant
    FROM public.session_participants
   WHERE id = _participant_id
     AND session_id = _session_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = '42501';
  END IF;

  IF v_participant.status = 'attended'::public.participant_status
     AND v_participant.attended_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'changed', false, 'participant_id', v_participant.id);
  END IF;

  -- The unlock gate is what proves the scanned player belongs in this room.
  IF NOT public.is_session_unlocked(_session_id, v_participant.user_id) THEN
    RAISE EXCEPTION 'not_unlocked' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('ilwir.attendance_stamp_authorized', 'on', true);

  UPDATE public.session_participants
     SET status      = 'attended'::public.participant_status,
         attended_at = v_now
   WHERE id = v_participant.id;

  PERFORM set_config('ilwir.attendance_stamp_authorized', 'off', true);

  INSERT INTO public.attendance_audit_log(
    session_id, participant_id, actor_id,
    action, previous_status, new_status, note, source
  ) VALUES (
    _session_id, v_participant.id, v_actor,
    'host_scan', v_participant.status, 'attended', NULL, 'host_camera'
  );

  RETURN jsonb_build_object('ok', true, 'changed', true, 'participant_id', v_participant.id);
END $$;

REVOKE ALL ON FUNCTION public.stamp_verified_attendance_by_host(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stamp_verified_attendance_by_host(uuid, uuid, text) TO authenticated;

COMMENT ON FUNCTION public.stamp_verified_attendance_by_host(uuid, uuid, text) IS
  'Authorized writer of session_participants.attended_at for the host camera-scan path. Requires host/admin authority AND possession of the session qr_token.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. The guard. Same shape as 20260818013401, with ONE added invariant:
--    `attended_at` may only change when an authorized stamper says so.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.guard_session_participant_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF actor IS NULL THEN
    RAISE EXCEPTION 'participant_update_unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- TRUST BOUNDARY -----------------------------------------------------------
  -- The verification stamp is not a participant-visible or host-visible write.
  -- It is produced only by stamp_verified_attendance* (SECURITY DEFINER,
  -- token-checked), which raise a transaction-local flag for the duration of
  -- their own UPDATE. A raw PostgREST PATCH cannot set that flag, so a host
  -- can no longer mint verified attendance by assignment.
  IF NEW.attended_at IS DISTINCT FROM OLD.attended_at THEN
    IF current_setting('ilwir.attendance_stamp_authorized', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'attended_at_is_server_authorized'
        USING ERRCODE = '42501',
              HINT = 'Use stamp_verified_attendance / stamp_verified_attendance_by_host.';
    END IF;
  END IF;
  -- -------------------------------------------------------------------------

  -- Hosts and admins keep moderation, confirmation, and emergency attendance
  -- recovery (status only — the stamp above is no longer theirs to write).
  IF public.is_session_host(OLD.session_id, actor)
     OR public.has_role(actor, 'admin'::public.app_role)
  THEN
    RETURN NEW;
  END IF;

  IF OLD.user_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'participant_update_forbidden' USING ERRCODE = '42501';
  END IF;

  -- Moderation, confirmation, attendance and payment links are host-controlled.
  IF to_jsonb(NEW) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at']
     IS DISTINCT FROM
     to_jsonb(OLD) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at']
  THEN
    RAISE EXCEPTION 'participant_protected_fields' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      OLD.status IN ('joined'::public.participant_status, 'waitlist'::public.participant_status)
      AND NEW.status = 'left'::public.participant_status
    ) THEN
      RAISE EXCEPTION 'participant_invalid_transition' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_session_participant_update ON public.session_participants;
CREATE TRIGGER guard_session_participant_update
  BEFORE UPDATE ON public.session_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_participant_update();

REVOKE ALL ON FUNCTION public.guard_session_participant_update() FROM PUBLIC;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Keep the existing atomic self-check-in RPC working.
--
--    `checkin_with_qr_self` (migration 20260703153838) already performs the
--    correct token + window + status checks and writes the flip and the audit
--    row atomically, so it is itself a legitimate authorized stamper. It only
--    needs to declare that to the new guard. Body reproduced verbatim from the
--    live definition with the single flag pair added.
-- ─────────────────────────────────────────────────────────────────────────────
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
  v_window_end   := COALESCE(v_session.end_at, v_session.start_at + interval '6 hours');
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

  -- A host emergency override deliberately leaves attended_at NULL. If that
  -- player later presents the real QR token, upgrade the existing
  -- host-attested row to verified instead of treating it as a no-op.
  IF v_participant.status = 'attended'::public.participant_status
     AND v_participant.attended_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true, 'changed', false,
      'previous_status', v_participant.status,
      'participant_id', v_participant.id
    );
  END IF;

  IF v_participant.status NOT IN (
    'joined'::public.participant_status,
    'attended'::public.participant_status
  ) THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Authorized stamper: declare it for this transaction only.
  PERFORM set_config('ilwir.attendance_stamp_authorized', 'on', true);

  UPDATE public.session_participants
     SET status = 'attended'::public.participant_status,
         attended_at = v_now
   WHERE id = v_participant.id;

  PERFORM set_config('ilwir.attendance_stamp_authorized', 'off', true);

  INSERT INTO public.attendance_audit_log(
    session_id, participant_id, actor_id,
    action, previous_status, new_status, note, source
  ) VALUES (
    _session_id, v_participant.id, v_actor,
    'self_check_in', v_participant.status, 'attended', NULL, 'self_qr'
  );

  RETURN jsonb_build_object(
    'ok', true, 'changed', true,
    'previous_status', v_participant.status,
    'participant_id', v_participant.id
  );
END $$;

REVOKE ALL ON FUNCTION public.checkin_with_qr_self(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkin_with_qr_self(uuid, text) TO authenticated;

-- VERIFY (run after apply, with real accounts):
--   1. host PATCH attended_at                 -> 42501 attended_at_is_server_authorized
--   2. host PATCH status='attended' only      -> 200; attended_at stays NULL;
--                                                attendanceProvenance() = "host_attested"
--   3. rpc stamp_verified_attendance, bad tok -> invalid_qr_token
--   4. rpc stamp_verified_attendance, real tok, joined participant
--                                             -> changed=true, attended_at non-null
--   5. repeat (4)                             -> changed=false (idempotent, no 2nd audit row)
--   6. non-host rpc stamp_verified_attendance_by_host -> not_host
