
-- =============================================================
-- PHASE A: revoke service_role EXECUTE on Part 5D chat moderation RPCs.
-- Every real caller (src/lib/payments-flow.functions.ts and host UI)
-- invokes these via request-scoped authenticated Supabase clients
-- (createServerFn + requireSupabaseAuth). No production service_role
-- caller exists; retaining the grant would only widen the blast radius
-- of a leaked service key.
-- =============================================================
REVOKE EXECUTE ON FUNCTION public.host_lock_chat(uuid) FROM service_role;
REVOKE EXECUTE ON FUNCTION public.host_unlock_chat(uuid, integer) FROM service_role;
REVOKE EXECUTE ON FUNCTION public.host_end_chat(uuid) FROM service_role;
REVOKE EXECUTE ON FUNCTION public.host_pin_message(uuid, boolean) FROM service_role;
REVOKE EXECUTE ON FUNCTION public.host_delete_message(uuid) FROM service_role;

-- =============================================================
-- PHASE C: participant moderation + QR revoke audit table.
-- Append-only, host/staff-read-only. Never stores nonce values,
-- message bodies, payment data, phone/email, or private notes.
-- Reason free-text is intentionally NOT copied here; the existing
-- verification_events row on participant_payments carries structured
-- rejection reasons where relevant.
-- =============================================================
CREATE TABLE IF NOT EXISTS public.session_participant_moderation_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL,
  target_user_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('block','remove','reinstate','revoke_qr')),
  prev_moderation_status text,
  new_moderation_status text,
  prev_participant_status text,
  new_participant_status text,
  revoked_nonce_count integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'sessions/$sessionId/host',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS session_participant_moderation_audit_session_created_idx
  ON public.session_participant_moderation_audit (session_id, created_at DESC);

GRANT SELECT ON public.session_participant_moderation_audit TO authenticated;
GRANT ALL   ON public.session_participant_moderation_audit TO service_role;

ALTER TABLE public.session_participant_moderation_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "participant_mod_audit read host or staff" ON public.session_participant_moderation_audit;
CREATE POLICY "participant_mod_audit read host or staff"
  ON public.session_participant_moderation_audit
  FOR SELECT
  TO authenticated
  USING (
    public.is_session_host(session_id, auth.uid())
    OR public.is_staff(auth.uid())
  );

-- =============================================================
-- host_moderate_participant — search_path='', fully qualified,
-- prev/new state captured, single-transaction audit insert,
-- no-op short-circuit (no audit on repeat action).
-- =============================================================
CREATE OR REPLACE FUNCTION public.host_moderate_participant(
  _session_id uuid,
  _user_id uuid,
  _action text,
  _reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
  _prev_mod text;
  _prev_status text;
  _new_mod text;
  _new_part_status public.participant_status;
  _notif_title text;
  _notif_body text;
  _revoked int := 0;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _action NOT IN ('block','remove','reinstate') THEN
    RAISE EXCEPTION 'Invalid action: %', _action;
  END IF;

  -- Host authority via sessions.host_id (works with Host Not Playing).
  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF _host IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can moderate participants'; END IF;

  -- Self-moderation blocked (product rule: host has no participant seat requirement,
  -- and even a playing host cannot moderate their own participant row).
  IF _user_id = _uid THEN RAISE EXCEPTION 'Host cannot moderate themselves'; END IF;

  -- Lock and capture prior state.
  SELECT COALESCE(moderation_status,'active'), status::text
    INTO _prev_mod, _prev_status
    FROM public.session_participants
    WHERE session_id = _session_id AND user_id = _user_id
    FOR UPDATE;
  IF _prev_mod IS NULL THEN RAISE EXCEPTION 'Participant not found'; END IF;

  IF _action = 'block' THEN
    _new_mod := 'blocked';
    _new_part_status := 'kicked';
    _notif_title := 'Removed from session';
    _notif_body := 'Your access to this session has been removed by the host. Contact the host for clarification.';
  ELSIF _action = 'remove' THEN
    _new_mod := 'removed';
    _new_part_status := 'left';
    _notif_title := 'Access revoked';
    _notif_body := 'Your access to this session has been removed by the host. Contact the host for clarification.';
  ELSE
    _new_mod := 'active';
    _new_part_status := 'joined';
    _notif_title := 'Access restored';
    _notif_body := 'The host has reinstated your access to this session.';
  END IF;

  -- No-op short-circuit: already in target state → no mutation, no audit row.
  IF _prev_mod = _new_mod AND _prev_status = _new_part_status::text THEN
    RETURN jsonb_build_object('ok', true, 'noop', true, 'moderation_status', _new_mod);
  END IF;

  UPDATE public.session_participants
    SET moderation_status = _new_mod,
        moderation_reason = COALESCE(_reason, moderation_reason),
        moderated_at = now(),
        moderated_by = _uid,
        status = _new_part_status
    WHERE session_id = _session_id AND user_id = _user_id;

  IF _action IN ('block','remove') THEN
    UPDATE public.session_qr_nonces
      SET consumed_at = now()
      WHERE session_id = _session_id
        AND user_id = _user_id
        AND consumed_at IS NULL;
    GET DIAGNOSTICS _revoked = ROW_COUNT;

    IF _action = 'block' THEN
      UPDATE public.participant_payments
        SET status = 'rejected',
            rejection_reason = COALESCE(_reason, 'Blocked by host'),
            approved_by = _uid,
            approved_at = now()
        WHERE session_id = _session_id
          AND user_id = _user_id
          AND status IN ('pending','approved');
    END IF;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, body, link)
  VALUES (
    _user_id,
    CASE WHEN _action = 'reinstate' THEN 'session_access_restored' ELSE 'session_access_revoked' END,
    _notif_title, _notif_body,
    '/sessions/' || _session_id::text
  );

  -- Existing operational trail (unchanged).
  INSERT INTO public.verification_events(
    session_id, payment_id, user_id, kind, severity, message, metadata
  ) VALUES (
    _session_id, NULL, _uid, 'moderation_action', 'info',
    'Host ' || _action || ' participant',
    jsonb_build_object('target_user', _user_id, 'reason', _reason)
  );

  -- Actor-history audit row (no reason free text, no nonce values).
  INSERT INTO public.session_participant_moderation_audit(
    session_id, actor_id, target_user_id, action,
    prev_moderation_status, new_moderation_status,
    prev_participant_status, new_participant_status,
    revoked_nonce_count, source
  ) VALUES (
    _session_id, _uid, _user_id, _action,
    _prev_mod, _new_mod,
    _prev_status, _new_part_status::text,
    _revoked, 'sessions/' || _session_id::text || '/host'
  );

  RETURN jsonb_build_object('ok', true, 'moderation_status', _new_mod, 'revoked_nonce_count', _revoked);
END $function$;

-- =============================================================
-- host_revoke_qr — search_path='', fully qualified,
-- prospective-only (no attendance rewrite), no-op emits no audit.
-- =============================================================
CREATE OR REPLACE FUNCTION public.host_revoke_qr(_session_id uuid, _user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
  _affected int;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF _host IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can revoke QR codes'; END IF;

  -- Prospective invalidation: only consume outstanding, unconsumed nonces.
  -- Existing session_participants.checked_in_at, attendance_audit_log,
  -- and scan_audit_log rows are untouched.
  UPDATE public.session_qr_nonces
    SET consumed_at = now()
    WHERE session_id = _session_id
      AND user_id = _user_id
      AND consumed_at IS NULL;
  GET DIAGNOSTICS _affected = ROW_COUNT;

  -- No-op: no live nonces → no audit row, no verification_events row.
  IF _affected = 0 THEN
    RETURN jsonb_build_object('ok', true, 'noop', true, 'invalidated', 0);
  END IF;

  INSERT INTO public.verification_events(
    session_id, user_id, kind, severity, message, metadata
  ) VALUES (
    _session_id, _uid, 'qr_revoked', 'info',
    'Host revoked QR for participant',
    jsonb_build_object('target_user', _user_id, 'invalidated', _affected)
  );

  INSERT INTO public.session_participant_moderation_audit(
    session_id, actor_id, target_user_id, action,
    revoked_nonce_count, source
  ) VALUES (
    _session_id, _uid, _user_id, 'revoke_qr',
    _affected, 'sessions/' || _session_id::text || '/host'
  );

  RETURN jsonb_build_object('ok', true, 'invalidated', _affected);
END $function$;

-- =============================================================
-- Grant matrix for the two amended RPCs.
-- PUBLIC/anon revoked; authenticated + service_role for parity with
-- the existing secdef-role-matrix contract on this pair (both still
-- pass through auth.uid()/host ownership internally — service_role
-- cannot bypass the host check because auth.uid() is NULL under
-- service_role and the fn raises 'Not authenticated').
-- =============================================================
REVOKE EXECUTE ON FUNCTION public.host_moderate_participant(uuid, uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.host_revoke_qr(uuid, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.host_moderate_participant(uuid, uuid, text, text) TO authenticated, service_role;
GRANT  EXECUTE ON FUNCTION public.host_revoke_qr(uuid, uuid) TO authenticated, service_role;
