-- ============================================================================
-- RUNTIME PROOF — spec 006 tasks S-C12r (guest promo) and S-C13r (welcome discount)
--
-- Run AFTER qa-fixtures-seed.sql and after walking the checkout in a browser
-- against the deployed build, HitPay SANDBOX only. These queries read what the
-- browser actually caused; they do not create anything.
--
-- Replace :order_id with the order the walk produced. Every block states its
-- expected result — a block with no stated expectation proves nothing.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- S-C12r · guest promo redemption
-- ---------------------------------------------------------------------------

-- 1. The order is a genuine GUEST order (no owner) and carries the resolved code.
--    EXPECT: user_id IS NULL, reward_code = the code entered, discount_code_id set.
SELECT 'S-C12r/1 guest order carries the code' AS check,
       o.id, o.user_id, o.guest_email IS NOT NULL AS has_guest_email,
       o.reward_code, o.discount_code_id,
       o.reward_percent, o.reward_amount_cents, o.reward_free_shipping,
       o.subtotal_cents, o.shipping_cents, o.total_cents
FROM public.orders o
WHERE o.id = :'order_id';

-- 2. The discount actually moved the money. For QA-AMT20 (RM20 off):
--    EXPECT: total_cents = subtotal_cents - 2000 + shipping_cents.
--    For QA-FREESHIP: EXPECT shipping_cents = 0 with reward_free_shipping = true.
--    A code recorded on the row but not reflected in total_cents is the failure
--    this check exists to catch — naming a discount is not applying one.
SELECT 'S-C12r/2 totals reflect the code' AS check,
       o.reward_code,
       o.subtotal_cents, o.reward_amount_cents, o.shipping_cents, o.total_cents,
       (o.subtotal_cents - COALESCE(o.reward_amount_cents, 0)
        - ROUND(o.subtotal_cents * COALESCE(o.reward_percent, 0) / 100.0)
        + o.shipping_cents) AS expected_total_cents,
       (o.total_cents = (o.subtotal_cents - COALESCE(o.reward_amount_cents, 0)
        - ROUND(o.subtotal_cents * COALESCE(o.reward_percent, 0) / 100.0)
        + o.shipping_cents)) AS totals_agree
FROM public.orders o
WHERE o.id = :'order_id';

-- 3. Usage was counted, so max_uses can ever be enforced.
--    EXPECT: used_count incremented relative to the value before the walk.
--    Record the BEFORE value when seeding; a bare number here proves nothing.
SELECT 'S-C12r/3 code usage counted' AS check, code, used_count, max_uses
FROM public.discount_codes WHERE code LIKE 'QA-%' ORDER BY code;

-- 4. NEGATIVE CONTROLS. Attempt each in the browser; none may produce an order.
--    QA-EXPIRED  -> rejected as expired
--    QA-MINSUB   -> rejected below min subtotal on a single-unit basket
--    an XP-level reward code -> rejected for a guest (account-only by design)
--    EXPECT: 0 rows. Any row means a code that should have been refused was
--    accepted, which is worse than the original missing input.
SELECT 'S-C12r/4 NEGATIVE CONTROL (expect 0 rows)' AS check, o.id, o.reward_code
FROM public.orders o
WHERE o.reward_code IN ('QA-EXPIRED', 'QA-MINSUB')
  AND o.created_at > now() - interval '2 hours';

-- ---------------------------------------------------------------------------
-- S-C13r · first-purchase welcome discount
-- ---------------------------------------------------------------------------

-- 5. The welcome discount is recorded on a first-purchase account.
--    EXPECT: signup_discount_cents > 0 and signup_discount_pct = 10.
--    Cross-check against what the payment step displayed: the quoted total and
--    total_cents must be equal. The defect was that they were not.
SELECT 'S-C13r/5 welcome discount recorded' AS check,
       o.id, o.user_id, o.signup_discount_cents, o.signup_discount_pct,
       o.bundle_discount_cents, o.member_discount_cents, o.member_tier_snapshot,
       o.subtotal_cents, o.total_cents
FROM public.orders o
WHERE o.id = :'order_id';

-- 6. Order of operations: the member percentage applies to the subtotal AFTER
--    the welcome discount, never additively on the raw subtotal.
--    EXPECT: member_discount_cents = round((subtotal - signup - bundle) * pct/100).
SELECT 'S-C13r/6 member pct applied after welcome' AS check,
       o.member_discount_pct,
       ROUND((o.subtotal_cents - COALESCE(o.signup_discount_cents,0)
              - COALESCE(o.bundle_discount_cents,0))
             * COALESCE(o.member_discount_pct,0) / 100.0) AS expected_member_cents,
       o.member_discount_cents,
       o.member_discount_cents = ROUND((o.subtotal_cents
              - COALESCE(o.signup_discount_cents,0)
              - COALESCE(o.bundle_discount_cents,0))
             * COALESCE(o.member_discount_pct,0) / 100.0) AS agrees
FROM public.orders o
WHERE o.id = :'order_id';

-- 7. THE ONCE-PER-USER GUARD. Place a SECOND order on the same account after
--    the first reaches paid, then run this.
--    EXPECT: exactly one row with signup_discount_cents > 0 for that user.
--    More than one means the welcome discount is repeatable — a revenue leak,
--    and the reason this check is not optional.
SELECT 'S-C13r/7 welcome granted at most once' AS check,
       o.user_id,
       count(*) FILTER (WHERE COALESCE(o.signup_discount_cents,0) > 0) AS orders_with_welcome,
       count(*) AS orders_total
FROM public.orders o
WHERE o.user_id = (SELECT user_id FROM public.orders WHERE id = :'order_id')
GROUP BY o.user_id;

-- 8. Audit trail exists for the money path.
--    EXPECT: at least one row per order touching the payment/audit tables.
SELECT 'S-C13r/8 audit rows exist' AS check,
       (SELECT count(*) FROM public.payment_audit_logs WHERE order_id = :'order_id') AS payment_audit_rows,
       (SELECT count(*) FROM public.payments WHERE order_id = :'order_id') AS payment_rows;
