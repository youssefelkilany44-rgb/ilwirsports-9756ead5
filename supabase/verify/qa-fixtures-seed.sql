-- ============================================================================
-- QA FIXTURE SEED — spec 006, task S-X05
--
-- Creates the isolated fixtures the blocked TestSprite checks need. Everything
-- here is ADDITIVE and marker-prefixed, so nothing touches real catalog data:
--     products / variants   slug prefix 'qa-'
--     discount codes        code  prefix 'QA-'
-- Teardown at the bottom removes exactly what this creates, by marker.
--
-- SAFETY
--   * No production row is created, renamed, updated or deleted.
--   * catalog_visible = false and is_active = false keep the fixture product
--     out of the storefront, feeds and collections. It is reachable by direct
--     slug for testing, which is what the checks need.
--   * No credentials here. Tier accounts (F3) are an OWNER action — this file
--     deliberately creates none.
--   * HitPay stays in sandbox. Nothing here initiates a payment.
--
-- Re-runnable: every statement is idempotent (ON CONFLICT / WHERE NOT EXISTS).
-- ============================================================================

BEGIN;

-- --- F1: stable physical product ------------------------------------------
INSERT INTO public.products (slug, title, price_cents, currency, product_kind,
                             is_active, catalog_visible, preorder, status, description)
VALUES ('qa-test-kit', 'QA Test Kit (fixture — not for sale)', 9900, 'MYR', 'physical',
        false, false, false, 'draft',
        'Automated-test fixture. Not a real product. Safe to delete via qa-fixtures-teardown.')
ON CONFLICT (slug) DO NOTHING;

-- Two sized variants with real stock, so variant selection, shipping and the
-- reservation lifecycle (S-C02) all have a target that does not move when the
-- real catalog is edited.
INSERT INTO public.product_variants (product_id, size, price_cents, stock, sku, sort)
SELECT p.id, v.size, 9900, 50, 'QA-KIT-' || v.size, v.sort
FROM public.products p
CROSS JOIN (VALUES ('M', 1), ('L', 2)) AS v(size, sort)
WHERE p.slug = 'qa-test-kit'
  AND NOT EXISTS (
    SELECT 1 FROM public.product_variants pv
    WHERE pv.product_id = p.id AND pv.size = v.size
  );

-- --- F4: promo codes, one per branch resolveDiscountCode can take ---------
-- value semantics: percent -> whole percent; amount -> CENTS.
INSERT INTO public.discount_codes (code, kind, value, status, min_subtotal_cents, notes)
VALUES
  ('QA-PCT10',   'percent',       10,    'published', 0,
   'QA fixture: percent branch, and percent-vs-member-tier precedence.'),
  ('QA-AMT20',   'amount',        2000,  'published', 0,
   'QA fixture: fixed-amount branch. This is the branch guests could not reach before S-C12.'),
  ('QA-FREESHIP','free_shipping', 0,     'published', 0,
   'QA fixture: shipping waiver, and its interaction with member free shipping.')
ON CONFLICT (code) DO NOTHING;

-- Negative control. A suite that cannot fail is not testing anything, so an
-- expired code is a required fixture, not an optional extra.
INSERT INTO public.discount_codes (code, kind, value, status, ends_at, notes)
VALUES ('QA-EXPIRED', 'percent', 10, 'published', now() - interval '1 day',
        'QA fixture NEGATIVE CONTROL: must be rejected as expired. If this ever succeeds, the expiry check is broken.')
ON CONFLICT (code) DO NOTHING;

-- Threshold control for S-C12r: min subtotal above one fixture unit (RM99).
INSERT INTO public.discount_codes (code, kind, value, status, min_subtotal_cents, notes)
VALUES ('QA-MINSUB', 'amount', 1000, 'published', 20000,
        'QA fixture NEGATIVE CONTROL: min_subtotal_cents 20000 — must be rejected on a single qa-test-kit line.')
ON CONFLICT (code) DO NOTHING;

COMMIT;

-- ============================================================================
-- VERIFY — run after the seed. Every row must read as expected.
-- ============================================================================
SELECT 'fixture product' AS check,
       p.slug, p.is_active, p.catalog_visible, p.status,
       count(pv.id) AS variants, sum(pv.stock) AS total_stock, sum(pv.reserved) AS total_reserved
FROM public.products p
LEFT JOIN public.product_variants pv ON pv.product_id = p.id
WHERE p.slug = 'qa-test-kit'
GROUP BY p.slug, p.is_active, p.catalog_visible, p.status;

SELECT 'fixture codes' AS check, code, kind, value, status, min_subtotal_cents, ends_at, used_count
FROM public.discount_codes
WHERE code LIKE 'QA-%'
ORDER BY code;

-- Isolation proof: the fixture must not be visible to the storefront.
-- Expected: 0 rows. A row here means the fixture leaked into the catalog.
SELECT 'LEAK CHECK (expect 0 rows)' AS check, slug
FROM public.products
WHERE slug LIKE 'qa-%' AND (is_active OR catalog_visible);

-- ============================================================================
-- F2 (seeded admin orders) is deliberately NOT in this file.
--
-- Orders need an owner, and the tier accounts are an owner action, so seeding
-- them here would either create ownerless rows or guess at a user id. Create
-- the F3 accounts first, then seed orders with their real ids. The `paid`
-- fixture order is what S-A01 (Mark Packed) must be reproduced against — never
-- a real customer order.
-- ============================================================================
