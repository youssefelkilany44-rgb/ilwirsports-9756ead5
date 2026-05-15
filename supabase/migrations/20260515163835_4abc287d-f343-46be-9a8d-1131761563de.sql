
-- Phase 1: moderation columns + helper functions

ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'active'
    CHECK (moderation_status IN ('active','blocked','removed')),
  ADD COLUMN IF NOT EXISTS moderation_reason text,
  ADD COLUMN IF NOT EXISTS moderated_at timestamptz,
  ADD COLUMN IF NOT EXISTS moderated_by uuid;

CREATE INDEX IF NOT EXISTS idx_session_participants_moderation
  ON public.session_participants (session_id, moderation_status);

-- Update the unlock predicate so blocked/removed participants lose access
CREATE OR REPLACE FUNCTION public.is_session_unlocked(_session_id uuid, _user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = _session_id AND s.host_id = _user_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.session_participants sp
      JOIN public.sessions s ON s.id = sp.session_id
      WHERE sp.session_id = _session_id
        AND sp.user_id = _user_id
        AND sp.status IN ('joined','attended')
        AND COALESCE(sp.moderation_status, 'active') = 'active'
        AND (
          COALESCE(s.fee_cents, 0) = 0
          OR EXISTS (
            SELECT 1 FROM public.participant_payments pp
            WHERE pp.session_id = _session_id
              AND pp.user_id = _user_id
              AND pp.status = 'approved'
          )
        )
    );
$function$;

-- Host-only moderation
CREATE OR REPLACE FUNCTION public.host_moderate_participant(
  _session_id uuid,
  _user_id uuid,
  _action text,
  _reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
  _new_mod text;
  _new_part_status public.participant_status;
  _notif_title text;
  _notif_body text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _action NOT IN ('block','remove','reinstate') THEN
    RAISE EXCEPTION 'Invalid action: %', _action;
  END IF;

  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF _host IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can moderate participants'; END IF;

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

  UPDATE public.session_participants
    SET moderation_status = _new_mod,
        moderation_reason = COALESCE(_reason, moderation_reason),
        moderated_at = now(),
        moderated_by = _uid,
        status = _new_part_status
    WHERE session_id = _session_id AND user_id = _user_id;

  IF _action IN ('block','remove') THEN
    -- invalidate outstanding QR nonces
    UPDATE public.session_qr_nonces
      SET consumed_at = now()
      WHERE session_id = _session_id
        AND user_id = _user_id
        AND consumed_at IS NULL;

    -- reject latest payment when blocking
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

  -- Notification to the user
  INSERT INTO public.notifications (user_id, type, title, body, link)
  VALUES (
    _user_id,
    CASE WHEN _action = 'reinstate' THEN 'session_access_restored' ELSE 'session_access_revoked' END,
    _notif_title, _notif_body,
    '/sessions/' || _session_id::text
  );

  -- Audit
  INSERT INTO public.verification_events(
    session_id, payment_id, user_id, kind, severity, message, metadata
  ) VALUES (
    _session_id, NULL, _uid, 'moderation_action', 'info',
    'Host ' || _action || ' participant',
    jsonb_build_object('target_user', _user_id, 'reason', _reason)
  );

  RETURN jsonb_build_object('ok', true, 'moderation_status', _new_mod);
END $function$;

-- Host-only revoke QR (without changing participation)
CREATE OR REPLACE FUNCTION public.host_revoke_qr(_session_id uuid, _user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
  _affected int;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can revoke QR codes'; END IF;

  UPDATE public.session_qr_nonces
    SET consumed_at = now()
    WHERE session_id = _session_id
      AND user_id = _user_id
      AND consumed_at IS NULL;
  GET DIAGNOSTICS _affected = ROW_COUNT;

  INSERT INTO public.verification_events(
    session_id, user_id, kind, severity, message, metadata
  ) VALUES (
    _session_id, _uid, 'qr_revoked', 'info',
    'Host revoked QR for participant',
    jsonb_build_object('target_user', _user_id, 'invalidated', _affected)
  );

  RETURN jsonb_build_object('ok', true, 'invalidated', _affected);
END $function$;

-- Host-only confirm pay-at-venue payment
CREATE OR REPLACE FUNCTION public.host_confirm_venue_payment(
  _session_id uuid,
  _user_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
  _pid uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can confirm payments'; END IF;

  UPDATE public.participant_payments
    SET status = 'approved',
        approved_by = _uid,
        approved_at = now()
    WHERE session_id = _session_id
      AND user_id = _user_id
      AND method = 'venue'
      AND status = 'pending'
    RETURNING id INTO _pid;

  IF _pid IS NULL THEN RAISE EXCEPTION 'No pending venue payment found'; END IF;

  UPDATE public.session_participants
    SET confirmed_at = now(),
        last_payment_id = _pid
    WHERE session_id = _session_id AND user_id = _user_id;

  INSERT INTO public.notifications (user_id, type, title, body, link)
  VALUES (
    _user_id, 'payment_approved',
    'Payment confirmed',
    'Your pay-at-venue payment has been confirmed. Your QR Attendance Pass is unlocked.',
    '/sessions/' || _session_id::text
  );

  RETURN jsonb_build_object('ok', true, 'payment_id', _pid);
END $function$;

-- Realtime
DO $$
BEGIN
  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.session_participants';
  EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.participant_payments';
  EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;
