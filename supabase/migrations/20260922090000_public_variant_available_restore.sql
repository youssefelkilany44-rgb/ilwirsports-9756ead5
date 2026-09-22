-- ============================================================================
-- Restore the customer-visible availability number: `available`
--
-- ROOT CAUSE (defects B + D share it)
--
-- Migration 20260914050000 appended `available` (stock - reserved) to
-- store_public_product_variants via CREATE OR REPLACE. Two later
-- Lovable-generated migrations then dropped and recreated that view WITHOUT
-- the column:
--   * 20260914114611 recreated variants without `available`;
--   * 20260914114939 dropped all four public views and recreated variants
--     without `available`.
-- Both sort AFTER 20260914050000, so on a fresh or upgraded apply the FINAL
-- state of the view has no `available` column. The reader
-- (store-public-catalogue.server.ts) degrades to `stock`, which overstates
-- availability by exactly the reserved hold — the oversell Lovable reported.
--
-- The historical self-referencing draft (a view recreated FROM itself, which
-- PostgreSQL accepts as an infinitely recursive rule) never landed in
-- committed history: every committed definition of store_public_products
-- selects from the base `products` table, and every child view selects from
-- its own base table with an EXISTS guard against store_public_products.
-- That half of the report is already repaired; this migration repairs the
-- live discrepancy it left behind.
--
-- WHAT THIS CHANGES
--
--   * `create or replace view` — appends `available` again. CREATE OR REPLACE
--     preserves the existing grants and options, so the security_barrier
--     contract from 20260914114939 is untouched.
--   * Base table source only (`public.product_variants`), never the view
--     itself. The EXISTS guard against store_public_products is preserved.
--   * Corrects the view comment, which 20260914114939 reverted to
--     "Stock is customer-visible availability".
--
-- SAFETY
--
--   * Additive and idempotent: one column appended, no table touched, no row
--     read or written by the migration itself, no data moves.
--   * Re-runnable: CREATE OR REPLACE is a fixed point.
--   * No history edited. Earlier migrations are immutable.
-- ============================================================================

create or replace view public.store_public_product_variants
  with (security_barrier = true) as
select v.id, v.product_id, v.package_id, v.sku, v.size, v.color,
       v.price_cents, v.stock, v.sort, v.gtin, v.mpn,
       -- Sellable units: what a customer can actually buy right now. Derived
       -- from the same predicate reserve_order_stock enforces, so the
       -- storefront and the reservation guard cannot disagree.
       greatest(coalesce(v.stock, 0) - coalesce(v.reserved, 0), 0) as available
from public.product_variants v
where exists (select 1 from public.store_public_products p where p.id = v.product_id);

comment on view public.store_public_product_variants is
  'Public variant contract. `stock` is on-hand quantity; `available` is sellable units (stock - reserved) and is what the UI must read. `reserved` is not projected.';

-- Self-healing privileges: CREATE OR REPLACE preserves the existing grants, so
-- these are normally no-ops. Re-asserted to match 20260914050000.
grant select on public.store_public_product_variants to anon, authenticated;
grant select on public.store_public_product_variants to service_role;

notify pgrst, 'reload schema';
