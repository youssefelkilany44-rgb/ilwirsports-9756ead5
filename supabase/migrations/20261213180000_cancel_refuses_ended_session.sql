-- F73 - a session whose end has passed cannot be cancelled.
--
-- What was wrong: public.cancel_session_with_audit refused only an already-cancelled
-- session. Handed a past session it would flip the status to cancelled, write a
-- high-priority session_change_log row, and for a paid session insert
-- session_cancelled_refund rows into payment_refund_events for every approved
-- participant payment - refunds recorded as owed for games that were actually played.
--
-- The path that reaches it: the series cancel counts and targets rows with
-- status = 'scheduled', and 9 past rows still carry that status. No series currently
-- mixes past and future occurrences (checked: 0 rows), so the normal "cancel this weekly
-- series" flow cannot reach a past game today. A host opening an ended session and
-- cancelling it directly could, if the host UI offers that.
--
-- The change: read end_at and refuse when it has passed. Nothing else in the function
-- is touched - same search_path, same host check, same idempotent already-cancelled
-- return, same change log, same refund ledger. The body below is the definition from
-- supabase/migrations/20260823190000_session_cancel_refund_ledger.sql, which is the
-- newest definition of this function in the repo, with three lines of read and one
-- refusal added. The publish lane should still diff it against the production
-- definition it captures before applying: tonight's boost change taught us that the
-- repo is not always the truth about production.
--
-- Deliberately separate from the session-status backfill so the two can be judged and
-- reverted independently.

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
  v_end timestamptz;
  v_refunds_owed integer := 0;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT host_id, status::text, title, fee_cents, end_at
    INTO v_host, v_prev_status, v_title, v_fee_cents, v_end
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

  -- F73: a session whose end has passed cannot be cancelled. Cancelling one flips a
  -- played game to cancelled, writes a high-priority change-log row, and - on a paid
  -- session - records a refund owed for every approved payment. Those are records of
  -- money owed for games that actually happened.
  IF v_end IS NOT NULL AND v_end < now() THEN
    RAISE EXCEPTION 'This session has already ended' USING ERRCODE = 'P0001';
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
