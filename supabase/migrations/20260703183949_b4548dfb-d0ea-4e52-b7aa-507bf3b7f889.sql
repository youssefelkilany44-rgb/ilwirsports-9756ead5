-- Part 5E reconciliation: block-induced payment rejection now writes payment_audit_logs atomically.
-- Only rows actually transitioning pending/approved -> rejected produce an audit row.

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
  _pay record;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _action NOT IN ('block','remove','reinstate') THEN
    RAISE EXCEPTION 'Invalid action: %', _action;
  END IF;

  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF _host IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can moderate participants'; END IF;
  IF _user_id = _uid THEN RAISE EXCEPTION 'Host cannot moderate themselves'; END IF;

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
      -- Lock affected payment rows, transition them, and emit one
      -- payment_audit_logs row per row that actually changed.
      FOR _pay IN
        SELECT id, status::text AS prev_status
          FROM public.participant_payments
          WHERE session_id = _session_id
            AND user_id = _user_id
            AND status IN ('pending','approved')
          FOR UPDATE
      LOOP
        UPDATE public.participant_payments
          SET status = 'rejected',
              rejection_reason = COALESCE(_reason, 'Blocked by host'),
              approved_by = _uid,
              approved_at = now()
          WHERE id = _pay.id;

        INSERT INTO public.payment_audit_logs(
          payment_id, session_id, actor_id, action,
          previous_status, new_status, reason
        ) VALUES (
          _pay.id, _session_id, _uid, 'rejected_by_moderation',
          _pay.prev_status, 'rejected', 'participant_blocked'
        );
      END LOOP;
    END IF;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, body, link)
  VALUES (
    _user_id,
    CASE WHEN _action = 'reinstate' THEN 'session_access_restored' ELSE 'session_access_revoked' END,
    _notif_title, _notif_body,
    '/sessions/' || _session_id::text
  );

  INSERT INTO public.verification_events(
    session_id, payment_id, user_id, kind, severity, message, metadata
  ) VALUES (
    _session_id, NULL, _uid, 'moderation_action', 'info',
    'Host ' || _action || ' participant',
    jsonb_build_object('target_user', _user_id, 'reason', _reason)
  );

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

-- Preserve locked-down grants (idempotent).
REVOKE EXECUTE ON FUNCTION public.host_moderate_participant(uuid, uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.host_moderate_participant(uuid, uuid, text, text) FROM service_role;
GRANT  EXECUTE ON FUNCTION public.host_moderate_participant(uuid, uuid, text, text) TO authenticated;