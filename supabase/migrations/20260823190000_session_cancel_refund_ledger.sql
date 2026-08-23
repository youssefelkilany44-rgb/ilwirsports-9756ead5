-- =============================================================================
-- 20260823190000 — Session-cancel refund ledger
-- =============================================================================
-- When a PAID session (fee_cents > 0) is cancelled by its host, every
-- participant with an APPROVED (i.e. paid, not yet refunded) payment is owed a
-- refund. Previously cancel_session_with_audit flipped status + wrote the
-- change-log entry but recorded NO refund obligation anywhere, so paid players
-- could silently lose their fee.
--
-- This migration re-issues cancel_session_with_audit with an appended,
-- append-only ledger step: for each approved participant_payments row it
-- inserts a payment_refund_events row with action =
-- 'session_cancelled_refund'. It does NOT flip payment status and does NOT
-- move money — the admin refund funnel stays the settlement authority. The
-- NOT EXISTS guard makes re-cancellation / retry idempotent.
--
-- Forward-only; supersedes the definition in 20260703160642.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.cancel_session_with_audit(
  _session_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_host uuid;
  v_prev_status text;
  v_title text;
  v_fee_cents integer;
  v_refunds_owed integer := 0;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT host_id, status::text, title, fee_cents
    INTO v_host, v_prev_status, v_title, v_fee_cents
  FROM public.sessions
  WHERE id = _session_id
  FOR UPDATE;

  IF v_host IS NULL THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_host <> v_actor THEN
    RAISE EXCEPTION 'Only the host can cancel this session' USING ERRCODE = '42501';
  END IF;

  IF v_prev_status = 'cancelled' THEN
    RETURN jsonb_build_object('changed', false, 'alreadyCancelled', true, 'title', v_title);
  END IF;

  UPDATE public.sessions SET status = 'cancelled' WHERE id = _session_id;

  INSERT INTO public.session_change_log
    (session_id, actor_id, field, prev_value, new_value, summary, priority)
  VALUES (
    _session_id, v_actor, 'status',
    v_prev_status, 'cancelled',
    'Session cancelled by host.',
    'high'
  );

  -- ------------------------------------------------------------------
  -- Paid-session refund ledger: one append-only entry per paid player.
  -- Ledger only — actual money movement stays with the admin refund flow.
  -- ------------------------------------------------------------------
  IF v_fee_cents > 0 THEN
    INSERT INTO public.payment_refund_events
      (payment_id, action, actor_id, note, amount_cents)
    SELECT
      pp.id,
      'session_cancelled_refund',
      v_actor,
      'Session cancelled by host; refund owed to participant.',
      pp.amount_cents
    FROM public.participant_payments pp
    WHERE pp.session_id = _session_id
      AND pp.status = 'approved'
      AND NOT EXISTS (
        SELECT 1 FROM public.payment_refund_events pre
        WHERE pre.payment_id = pp.id
          AND pre.action = 'session_cancelled_refund'
      );
    GET DIAGNOSTICS v_refunds_owed = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'changed', true,
    'title', v_title,
    'prev_status', v_prev_status,
    'refunds_owed', v_refunds_owed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_session_with_audit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_session_with_audit(uuid) TO authenticated;
