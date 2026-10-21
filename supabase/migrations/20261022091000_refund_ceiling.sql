-- 022 / lane S / T016 — FR-012 refund ceiling (PD P0 #5).
--
-- Owner rule (Q1, 2026-10-22): a refund is allowed only when the order is paid or
-- already in fulfilment, and the cumulative refunds may never exceed the amount
-- actually captured.
--
-- Before this guard the ceiling lived only in `executeRefundOrder` (a read, then
-- a provider call). Two concurrent partial refunds on the same order both read
-- "0 refunded so far" and both passed, so the pair could return more money than
-- was ever captured, and an order that was never paid could be "refunded".
--
-- The guard is one SECURITY DEFINER function that locks the order row FOR UPDATE,
-- so the second concurrent caller blocks until the first has written its
-- refund_requests row and then sees it.
--
-- Enum note: `order_status` has no `fulfilled` or `partially_refunded` label, and
-- this migration does NOT add one (a new enum value cannot be used in the same
-- transaction that creates it, and the app already derives "partially refunded"
-- from refund_requests). The fulfilment labels are paid / packed / shipped /
-- delivered. `refunded` is terminal and therefore refused: money already went
-- back in full.
--
-- Forward-only. Idempotent. No TRUNCATE. Safe to re-run.

SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.assert_refund_allowed(
  p_order_id uuid,
  p_amount_cents integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _order public.orders%rowtype;
  _captured int := 0;
  _refunded int := 0;
  _allowed text[] := ARRAY['paid', 'packed', 'shipped', 'delivered'];
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'refund_invalid_order' USING ERRCODE = '22023';
  END IF;
  IF p_amount_cents IS NULL OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'refund_invalid_amount' USING ERRCODE = '22023';
  END IF;

  -- The lock is the whole point: every refund decision for this order serializes here.
  SELECT * INTO _order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'refund_order_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (_order.status::text = ANY (_allowed)) THEN
    RAISE EXCEPTION 'refund_status_not_allowed: order is %', _order.status
      USING ERRCODE = '22023';
  END IF;

  -- Captured money is the ceiling, not the order total: a promo or a failed
  -- capture must never be refundable as if it had been paid.
  SELECT COALESCE(MAX(amount_cents), 0) INTO _captured
    FROM public.payments
   WHERE order_id = p_order_id
     AND status::text IN ('succeeded', 'refunded', 'partially_refunded');

  IF _captured <= 0 THEN
    RAISE EXCEPTION 'refund_no_captured_payment' USING ERRCODE = '22023';
  END IF;

  -- Only money actually returned counts. `processing` / `UNVERIFIED` rows are
  -- deliberately excluded: the caller already refuses a new refund while one is
  -- in flight, and counting an unconfirmed amount would understate the ceiling.
  SELECT COALESCE(SUM(amount_cents), 0) INTO _refunded
    FROM public.refund_requests
   WHERE order_id = p_order_id
     AND status = 'refunded';

  IF _refunded + p_amount_cents > _captured THEN
    RAISE EXCEPTION 'refund_exceeds_captured: refunded % + requested % > captured %',
      _refunded, p_amount_cents, _captured
      USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_status', _order.status::text,
    'captured_cents', _captured,
    'refunded_cents', _refunded,
    'requested_cents', p_amount_cents,
    'remaining_cents', GREATEST(0, _captured - _refunded),
    'fully_refunded_after', (_refunded + p_amount_cents) >= _captured
  );
END $$;

COMMENT ON FUNCTION public.assert_refund_allowed(uuid, integer) IS
  'FR-012 refund ceiling. Locks the order row, refuses a non-fulfilment status and a cumulative refund above the captured amount. Call before every provider refund.';

-- Only the service role may ask (it is a money path, never a client call).
REVOKE ALL ON FUNCTION public.assert_refund_allowed(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_refund_allowed(uuid, integer) TO service_role;
