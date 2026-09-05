-- Migration: 20260906000000_backfill_orders_stuck_pending.sql
-- Repairs orders that were paid by the customer but never marked paid by the app.
--
-- WHY THIS EXISTS
-- Measured against the live database 2026-09-05: 48 orders, 2 paid, both from June.
-- Six HitPay webhooks between 2026-08-20 and 2026-09-03 arrived with
-- signature_valid = true and http_status = 200, and every one of their orders was
-- still `pending`. The handler destructured only `data` from
-- `.update({ status: "paid" })`, so a rejected write looked exactly like a
-- successful one and it still answered 200 - which tells HitPay the event is
-- settled and stops the retries. Fixed in the handler; this repairs the rows the
-- outage left behind.
--
-- PROPOSED ONLY - DO NOT APPLY TO LIVE DB WITHOUT OWNER APPROVAL.
-- Run section 1 first and read the output. Only run section 2 if the list is
-- what you expect.

-- ---------------------------------------------------------------------------
-- 1) READ-ONLY. What would change, and why each row qualifies.
--    An order qualifies only when a webhook for it verified its signature,
--    reported a terminal success, and returned 2xx. Nothing here infers payment
--    from an amount, a timestamp, or the absence of evidence.
-- ---------------------------------------------------------------------------
SELECT
  o.id            AS order_id,
  o.status        AS current_status,
  o.total_cents,
  o.currency,
  o.payment_mode,
  o.created_at    AS ordered_at,
  w.created_at    AS webhook_at,
  w.event_type,
  w.http_status
FROM public.orders o
JOIN public.webhook_events w
  ON w.order_id = o.id
WHERE o.status = 'pending'
  AND w.provider = 'hitpay'
  AND w.signature_valid IS TRUE
  AND w.http_status BETWEEN 200 AND 299
  AND lower(w.event_type) IN ('completed', 'succeeded')
ORDER BY w.created_at DESC;

-- ---------------------------------------------------------------------------
-- 2) THE REPAIR. Same predicate, wrapped so it is all-or-nothing.
--
--    The BEFORE UPDATE triggers on orders fire normally: stock decrements and
--    the reservation hold is consumed, which is what a real sale does. That is
--    deliberate - these ARE real sales that the app failed to record.
--
--    Every row is written to store_audit_log first, so the repair is auditable
--    and reversible by inspection rather than by memory.
-- ---------------------------------------------------------------------------
BEGIN;

CREATE TEMP TABLE _orders_to_repair ON COMMIT DROP AS
SELECT DISTINCT o.id, o.status AS previous_status, o.total_cents, o.currency
FROM public.orders o
JOIN public.webhook_events w
  ON w.order_id = o.id
WHERE o.status = 'pending'
  AND w.provider = 'hitpay'
  AND w.signature_valid IS TRUE
  AND w.http_status BETWEEN 200 AND 299
  AND lower(w.event_type) IN ('completed', 'succeeded');

INSERT INTO public.store_audit_log (actor, action, entity, entity_id, before, after)
SELECT
  NULL,
  'order_backfilled_paid_after_webhook_outage',
  'order',
  r.id,
  jsonb_build_object('status', r.previous_status, 'total_cents', r.total_cents),
  jsonb_build_object(
    'status', 'paid',
    'reason', 'verified hitpay webhook returned 2xx but the orders update was silently dropped',
    'migration', '20260906000000'
  )
FROM _orders_to_repair r;

UPDATE public.orders o
SET status = 'paid'
FROM _orders_to_repair r
WHERE o.id = r.id
  AND o.status = 'pending';

-- Bring the payment row along where one exists. Orders created on 2026-09-02/03
-- have no hitpay payments row at all - that is a separate defect in checkout and
-- is deliberately NOT invented here. A missing row stays missing and visible.
UPDATE public.payments p
SET status = 'succeeded'
FROM _orders_to_repair r
WHERE p.order_id = r.id
  AND p.provider = 'hitpay'
  AND p.status IS DISTINCT FROM 'succeeded';

COMMIT;

-- ---------------------------------------------------------------------------
-- 3) VERIFY. Should return zero rows. If it does not, the update was rejected
--    again and the cause is in the triggers, not the handler - read the error.
-- ---------------------------------------------------------------------------
SELECT o.id, o.status
FROM public.orders o
JOIN public.webhook_events w ON w.order_id = o.id
WHERE o.status = 'pending'
  AND w.provider = 'hitpay'
  AND w.signature_valid IS TRUE
  AND w.http_status BETWEEN 200 AND 299
  AND lower(w.event_type) IN ('completed', 'succeeded');
