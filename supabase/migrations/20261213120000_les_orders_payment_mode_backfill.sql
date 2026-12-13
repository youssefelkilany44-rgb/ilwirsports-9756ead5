-- Backfill orders.payment_mode for Little Egypt Shop orders from the only
-- record of the environment that was actually used: les_payment_attempts.mode.
--
-- Why: les_create_whatsapp_order_v1 inserts into orders without naming
-- payment_mode, so every LES order kept the column default 'sandbox' even when
-- HitPay was called on the live handle. startLesHitpayPayment now stamps the
-- resolved mode going forward; this fixes the rows created before that.
--
-- Guard rails:
--   * LES only: store_slug = 'littleegyptshop'.
--   * An order with no matching attempt is LEFT ALONE. No attempt means no
--     evidence, and guessing 'sandbox' is the one mistake that hides real money.
--   * An order whose attempts disagree (two different modes) is LEFT ALONE and
--     listed for a human. One distinct mode is required before we write.
--   * Rows that already match are not touched.
--
-- Run STEP 1 first and read the counts. STEP 2 is the write. STEP 3 verifies.

-- STEP 1 — pre-flight, read-only. What would change, and what is being skipped.
WITH les AS (
  SELECT o.id,
         o.payment_mode                       AS current_mode,
         min(a.mode)                          AS derived_mode,
         count(DISTINCT a.mode)               AS distinct_modes
  FROM public.orders o
  JOIN public.les_payment_attempts a ON a.order_id = o.id
  WHERE o.store_slug = 'littleegyptshop'
  GROUP BY o.id, o.payment_mode
)
SELECT current_mode,
       derived_mode,
       count(*)                                              AS rows_would_change,
       count(*) FILTER (WHERE distinct_modes > 1)             AS of_which_conflicting_attempts
FROM les
WHERE current_mode IS DISTINCT FROM derived_mode
GROUP BY current_mode, derived_mode
ORDER BY rows_would_change DESC;

-- STEP 1b — what is being skipped because there is no attempt to derive from.
SELECT count(*) AS les_orders_without_any_attempt
FROM public.orders o
WHERE o.store_slug = 'littleegyptshop'
  AND NOT EXISTS (SELECT 1 FROM public.les_payment_attempts a WHERE a.order_id = o.id);

-- STEP 2 — the write.
WITH les AS (
  SELECT o.id,
         min(a.mode)            AS derived_mode,
         count(DISTINCT a.mode) AS distinct_modes
  FROM public.orders o
  JOIN public.les_payment_attempts a ON a.order_id = o.id
  WHERE o.store_slug = 'littleegyptshop'
  GROUP BY o.id
)
UPDATE public.orders o
SET payment_mode = les.derived_mode
FROM les
WHERE o.id = les.id
  AND les.distinct_modes = 1
  AND les.derived_mode IN ('live', 'sandbox')
  AND o.payment_mode IS DISTINCT FROM les.derived_mode;

-- STEP 3 — verify: LES orders whose order row and attempt row still disagree.
SELECT o.id, o.payment_mode AS order_mode, min(a.mode) AS attempt_mode
FROM public.orders o
JOIN public.les_payment_attempts a ON a.order_id = o.id
WHERE o.store_slug = 'littleegyptshop'
GROUP BY o.id, o.payment_mode
HAVING count(DISTINCT a.mode) = 1
   AND o.payment_mode IS DISTINCT FROM min(a.mode);
