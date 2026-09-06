-- Migration: 20260906040000_recover_orders_swept_after_payment.sql
--
-- WHY THE EARLIER BACKFILL FOUND NOTHING
--
-- 20260906000000 repaired orders whose status was still `pending`. When the
-- owner ran it, it returned no rows - not because there was nothing to repair,
-- but because a second defect had already moved the evidence.
--
-- At 2026-09-05T04:50:00.673805Z the sweeper hook
-- (api.public.hooks.sweep-pending-orders) abandoned 20 stale orders in one
-- write. Its docstring promised "after 15 min with no succeeded payment"; its
-- query never checked for a payment. Among the orders it cancelled:
--
--   f1787c52  payments.status = 'succeeded'   -- a real, confirmed HitPay payment
--   de428eb9  webhook verified, http 200, event completed
--   22a49f6d  webhook verified, http 200, event completed
--
-- So the sequence for a real customer was: pay -> webhook refused by the
-- support-message trigger -> order stuck `pending` -> sweeper cancels the paid
-- order and releases its stock. Both causes are now fixed in code
-- (20260906030000 and the sweeper's payment guard). This migration recovers the
-- orders the outage already destroyed.
--
-- PROPOSED ONLY - RUN SECTION 1 AND READ IT BEFORE RUNNING SECTION 2.

-- ---------------------------------------------------------------------------
-- 1) READ-ONLY. Every order with real evidence of payment that is not `paid`.
--
--    Two independent signals, either one sufficient. They are separate because
--    the outage proved they disagree: f1787c52 had a succeeded payment and no
--    paid order, while the 2026-09-02/03 orders had verified webhooks and no
--    payment row at all. Requiring both would miss half of them.
--
--    Nothing here infers payment from an amount, a timestamp, or the absence of
--    evidence.
-- ---------------------------------------------------------------------------
SELECT
  o.id                AS order_id,
  o.status            AS current_status,
  o.total_cents,
  o.currency,
  o.payment_mode,
  o.created_at        AS ordered_at,
  o.updated_at        AS last_touched,
  EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.order_id = o.id AND p.status = 'succeeded'
  )                   AS has_settled_payment,
  EXISTS (
    SELECT 1 FROM public.webhook_events w
    WHERE w.order_id = o.id
      AND w.signature_valid IS TRUE
      AND w.http_status BETWEEN 200 AND 299
      AND lower(w.event_type) IN ('completed', 'succeeded')
  )                   AS has_verified_webhook
FROM public.orders o
WHERE o.status IN ('pending', 'abandoned')
  AND (
    EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.order_id = o.id AND p.status = 'succeeded'
    )
    OR EXISTS (
      SELECT 1 FROM public.webhook_events w
      WHERE w.order_id = o.id
        AND w.signature_valid IS TRUE
        AND w.http_status BETWEEN 200 AND 299
        AND lower(w.event_type) IN ('completed', 'succeeded')
    )
  )
ORDER BY o.created_at DESC;

-- ---------------------------------------------------------------------------
-- 2) THE REPAIR. Same predicate, all-or-nothing.
--
--    Moving abandoned -> paid re-fires the order triggers, so stock decrements
--    and the reservation is consumed. That is correct: these are real sales the
--    app failed to record. Section 3 prints the affected variants so the stock
--    can be eyeballed rather than assumed.
--
--    Every row is written to store_audit_log first, so the repair is auditable
--    by inspection rather than by memory.
-- ---------------------------------------------------------------------------
BEGIN;

CREATE TEMP TABLE _orders_to_recover ON COMMIT DROP AS
SELECT o.id, o.status AS previous_status, o.total_cents, o.currency
FROM public.orders o
WHERE o.status IN ('pending', 'abandoned')
  AND (
    EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.order_id = o.id AND p.status = 'succeeded'
    )
    OR EXISTS (
      SELECT 1 FROM public.webhook_events w
      WHERE w.order_id = o.id
        AND w.signature_valid IS TRUE
        AND w.http_status BETWEEN 200 AND 299
        AND lower(w.event_type) IN ('completed', 'succeeded')
    )
  );

INSERT INTO public.store_audit_log (actor, action, entity, entity_id, before, after)
SELECT
  NULL,
  'order_recovered_after_webhook_outage_and_sweep',
  'order',
  r.id,
  jsonb_build_object('status', r.previous_status, 'total_cents', r.total_cents),
  jsonb_build_object(
    'status', 'paid',
    'reason', 'customer paid; webhook was refused by the support-message trigger and the sweeper then cancelled the order',
    'migration', '20260906040000'
  )
FROM _orders_to_recover r;

UPDATE public.orders o
SET status = 'paid'
FROM _orders_to_recover r
WHERE o.id = r.id
  AND o.status IN ('pending', 'abandoned');

-- Bring the payment row along where one exists. Orders with no payments row at
-- all keep none: that gap is a separate checkout defect and inventing a row
-- here would hide it.
UPDATE public.payments p
SET status = 'succeeded'
FROM _orders_to_recover r
WHERE p.order_id = r.id
  AND p.status <> 'succeeded';

COMMIT;

-- ---------------------------------------------------------------------------
-- 3) VERIFY. The first query must return zero rows. The second shows which
--    variants had stock decremented by the repair, so the counts can be
--    checked against what is physically on the shelf.
-- ---------------------------------------------------------------------------
SELECT o.id, o.status
FROM public.orders o
WHERE o.status IN ('pending', 'abandoned')
  AND (
    EXISTS (SELECT 1 FROM public.payments p
            WHERE p.order_id = o.id AND p.status = 'succeeded')
    OR EXISTS (SELECT 1 FROM public.webhook_events w
               WHERE w.order_id = o.id
                 AND w.signature_valid IS TRUE
                 AND w.http_status BETWEEN 200 AND 299
                 AND lower(w.event_type) IN ('completed', 'succeeded'))
  );

SELECT oi.variant_id, sum(oi.quantity) AS units_now_sold, v.stock, v.reserved
FROM public.order_items oi
JOIN public.orders o ON o.id = oi.order_id
LEFT JOIN public.product_variants v ON v.id = oi.variant_id
WHERE o.status = 'paid'
  AND o.updated_at > now() - interval '10 minutes'
GROUP BY oi.variant_id, v.stock, v.reserved;
