-- ============================================================================
-- QA FIXTURE TEARDOWN — spec 006, task S-X05
--
-- Removes exactly what qa-fixtures-seed.sql creates, selected by marker.
-- Run the PRE-FLIGHT block first and read it. It is there so a teardown can
-- never delete something a fixture merely touched.
-- ============================================================================

-- --- PRE-FLIGHT: what will be removed, and what is attached to it ----------
-- Read this before running the DELETE block.
SELECT 'products to delete' AS scope, slug, id FROM public.products WHERE slug LIKE 'qa-%';

SELECT 'codes to delete' AS scope, code, used_count FROM public.discount_codes WHERE code LIKE 'QA-%';

-- STOP CONDITION. If this returns any row, a real order references a fixture.
-- Do NOT run the DELETE block: deleting would either cascade into order history
-- or fail on the foreign key. Investigate first.
SELECT 'BLOCKER — orders referencing fixture variants (expect 0 rows)' AS scope,
       o.id AS order_id, o.status, o.created_at
FROM public.orders o
JOIN public.order_items oi ON oi.order_id = o.id
JOIN public.product_variants pv ON pv.id = oi.variant_id
JOIN public.products p ON p.id = pv.product_id
WHERE p.slug LIKE 'qa-%';

-- Same stop condition for codes: a redeemed fixture code is attached to an order.
SELECT 'BLOCKER — orders referencing fixture codes (expect 0 rows)' AS scope,
       o.id AS order_id, o.reward_code, o.status
FROM public.orders o
JOIN public.discount_codes dc ON dc.id = o.discount_code_id
WHERE dc.code LIKE 'QA-%';

-- --- DELETE (run only when both BLOCKER queries returned 0 rows) -----------
-- Uncomment to execute.
--
-- BEGIN;
--   DELETE FROM public.product_variants
--    WHERE product_id IN (SELECT id FROM public.products WHERE slug LIKE 'qa-%');
--   DELETE FROM public.products      WHERE slug LIKE 'qa-%';
--   DELETE FROM public.discount_codes WHERE code LIKE 'QA-%';
-- COMMIT;

-- --- POST: confirm the catalog is back to its prior state -----------------
-- Both must return 0.
SELECT 'remaining fixture products (expect 0)' AS check, count(*) FROM public.products WHERE slug LIKE 'qa-%';
SELECT 'remaining fixture codes (expect 0)'    AS check, count(*) FROM public.discount_codes WHERE code LIKE 'QA-%';
