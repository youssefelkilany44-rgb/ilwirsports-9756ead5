-- ============================================================================
-- Phase C (R4, 2026-10-19) — host-side refund ledger rows.
--
-- Defect: payment_refund_events has SELECT policies only. The host's direct
-- INSERTs were refused by RLS. The decision row in decidePayment and the refund
-- row in processRefund did not check the error, so the ledger row never existed
-- and nothing said so. issueManualRefund in host-ops checked it and threw, so
-- that action has always failed at the insert.
--
-- Fix: one narrow SECURITY DEFINER RPC that writes a ledger row for a payment
-- only when the caller is that session's host or an admin. actor_id is pinned
-- to auth.uid(), not taken from the client.
--
-- Restricted 2026-10-20 (planner review): the only action it records is
-- manual_host_refund. Decision and settlement rows are written atomically by
-- decide_payment_with_ledger and record_refund_with_ledger (20261019170000), so
-- this RPC no longer accepts them. The payer's refund_requested row (written by
-- request_my_refund, 20261019130000) is not accepted here either.
--
-- Forward-only and idempotent. NOT applied by the agent; the owner applies it
-- with lock_timeout 8 s. No RLS policy is changed and no table grant is added.
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.record_payment_refund_event(
  _payment_id uuid,
  _action text,
  _note text DEFAULT NULL,
  _amount_cents integer DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _session_id uuid;
  _id uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;
  IF _action IS NULL OR _action <> 'manual_host_refund' THEN
    RAISE EXCEPTION 'INVALID_REFUND_ACTION' USING ERRCODE = '22023';
  END IF;
  IF length(_note) > 500 THEN
    RAISE EXCEPTION 'INVALID_NOTE' USING ERRCODE = '22023';
  END IF;
  IF _amount_cents IS NOT NULL AND _amount_cents < 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = '22023';
  END IF;

  SELECT pp.session_id INTO _session_id
    FROM public.participant_payments pp
   WHERE pp.id = _payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.is_session_host(_session_id, _uid)
    OR public.has_role(_uid, 'admin'::public.app_role)
    OR public.has_role(_uid, 'super_admin'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'NOT_HOST' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.payment_refund_events (payment_id, action, actor_id, note, amount_cents)
  VALUES (_payment_id, _action, _uid, _note, _amount_cents)
  RETURNING id INTO _id;
  RETURN _id;
END
$$;

REVOKE ALL ON FUNCTION public.record_payment_refund_event(uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_payment_refund_event(uuid, text, text, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- POST-APPLY VERIFICATION (each SHOULD hold):
--   session host, manual refund obligation -> one payment_refund_events row, actor = host
--   admin, any session                     -> row written
--   payer or stranger                      -> NOT_HOST, no row
--   action approved, refunded, refund_requested -> INVALID_REFUND_ACTION, no row
--   anon EXECUTE                           -> permission denied
