-- ============================================================================
-- Phase C follow-up (2026-10-19) — the host's decision and refund write the
-- payment status and its ledger row in ONE transaction.
--
-- Defect: decidePayment (host decision) and processRefund (host refund) wrote the
-- ledger row first, through record_payment_refund_event (20261019150000), and then
-- updated participant_payments.status in a separate statement. If that update
-- failed after the row was written, the row stayed: the ledger recorded a decision
-- that never applied, and a retry wrote a second row for it.
--
-- Fix: each call is one SECURITY DEFINER function. PostgreSQL runs a function as
-- one transaction, so the function locks the payment row, checks that the caller
-- hosts the session, writes the status and appends the ledger row. If any step
-- fails, all of them roll back.
--   decide_payment_with_ledger(payment, decision, reason) -> ledger row id, or
--     NULL when the payment already carries this decision (nothing written).
--   record_refund_with_ledger(payment, amount, note)      -> ledger row id.
-- The rules are the ones the TypeScript already applies: the session host only
-- (no admin path); the same decision again is a no-op; a changed decision is
-- applied. No transition rules are added and refunds are not deduplicated.
--
-- Forward-only and idempotent. NOT applied by the agent; the owner applies it with
-- lock_timeout 8 s, after 20261019140000 and 20261019150000. No RLS policy is
-- changed and no table grant is added.
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.decide_payment_with_ledger(
  _payment_id uuid,
  _decision text,
  _reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _session_id uuid;
  _previous text;
  _ledger_id uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;
  IF _decision IS NULL OR _decision NOT IN ('approved', 'rejected', 'reupload_requested') THEN
    RAISE EXCEPTION 'INVALID_DECISION' USING ERRCODE = '22023';
  END IF;
  IF length(_reason) > 500 THEN
    RAISE EXCEPTION 'INVALID_NOTE' USING ERRCODE = '22023';
  END IF;

  -- Lock the row, so the duplicate check and the write see one state.
  SELECT pp.session_id, pp.status::text INTO _session_id, _previous
    FROM public.participant_payments pp
   WHERE pp.id = _payment_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_session_host(_session_id, _uid) THEN
    RAISE EXCEPTION 'NOT_HOST' USING ERRCODE = '42501';
  END IF;

  -- The same decision again writes nothing: no status write, no second ledger row.
  IF _previous = _decision THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.payment_refund_events (payment_id, action, actor_id, note)
  VALUES (_payment_id, _decision, _uid, _reason)
  RETURNING id INTO _ledger_id;

  UPDATE public.participant_payments pp
     SET status = _decision::public.payment_review_status,
         approved_by = _uid,
         approved_at = now(),
         rejection_reason = CASE WHEN _decision <> 'approved' THEN _reason ELSE pp.rejection_reason END
   WHERE pp.id = _payment_id;

  RETURN _ledger_id;
END
$$;

CREATE OR REPLACE FUNCTION public.record_refund_with_ledger(
  _payment_id uuid,
  _amount_cents integer,
  _note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _session_id uuid;
  _ledger_id uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;
  IF _amount_cents IS NULL OR _amount_cents < 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = '22023';
  END IF;
  IF length(_note) > 500 THEN
    RAISE EXCEPTION 'INVALID_NOTE' USING ERRCODE = '22023';
  END IF;

  SELECT pp.session_id INTO _session_id
    FROM public.participant_payments pp
   WHERE pp.id = _payment_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_session_host(_session_id, _uid) THEN
    RAISE EXCEPTION 'NOT_HOST' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.payment_refund_events (payment_id, action, actor_id, note, amount_cents)
  VALUES (_payment_id, 'refunded', _uid, _note, _amount_cents)
  RETURNING id INTO _ledger_id;

  UPDATE public.participant_payments pp
     SET status = 'refunded'::public.payment_review_status,
         refund_amount_cents = _amount_cents,
         refunded_at = now()
   WHERE pp.id = _payment_id;

  RETURN _ledger_id;
END
$$;

REVOKE ALL ON FUNCTION public.decide_payment_with_ledger(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_payment_with_ledger(uuid, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.record_refund_with_ledger(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_refund_with_ledger(uuid, integer, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- POST-APPLY VERIFICATION (each SHOULD hold):
--   session host, decide 'rejected' with reason -> one ledger row; status rejected
--   same decision again                         -> NULL returned; no second row
--   forced failure on the status update         -> error; no ledger row; status unchanged
--   session host, settle refund with amount     -> one 'refunded' row; status refunded
--   payer or stranger, either RPC               -> NOT_HOST; no row, no change
--   anon EXECUTE either RPC                     -> permission denied
