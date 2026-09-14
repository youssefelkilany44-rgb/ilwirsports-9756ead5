-- ============================================================================
-- Publish the customer-visible availability number: `available`
--
-- THE DEFECT
--
-- Every public surface decided availability with `(variant.stock ?? 0) > 0`.
-- That is not the number a customer can buy. The sellable number is
-- `stock - reserved`, where `reserved` is the hold another shopper's pending
-- order has already taken. The database agrees: `reserve_order_stock`
-- (20260821140000) refuses with
--
--     update public.product_variants set reserved = reserved + r.quantity
--      where id = r.variant_id and (stock - reserved) >= r.quantity;
--     if not found then raise exception 'INSUFFICIENT_STOCK:%' ...
--
-- So a variant with stock = 1 and reserved = 1 is genuinely unsellable, while
-- the storefront advertised it as buyable. The UI and the authority disagreed
-- by construction, and the shopper got a dead tap.
--
-- WHY THE FIX IS A VIEW COLUMN AND NOT A CLIENT CHANGE
--
-- `store_public_product_variants` deliberately withholds `reserved`: it is an
-- operational column and has no business in a public contract. The storefront
-- reads through the PUBLIC client (src/lib/store-public-client.server.ts), so
-- it genuinely cannot see `reserved` and cannot compute the number itself.
-- Re-adding `reserved` to the public surface would leak inventory operation
-- detail to fix a display bug.
--
-- The correct shape is therefore: the server publishes the DERIVED number and
-- nobody re-derives it. `available` is a plain integer, safe to expose, and
-- exactly the quantity the reservation guard will accept.
--
-- WHAT THIS CHANGES
--
--   * `create or replace view` — the existing columns keep their names, types
--     and order, so every current `select` keeps working unchanged. Only one
--     column is appended, which is the one form of view replacement that does
--     not require dropping the view (and therefore does not drop its grants).
--   * `security_barrier = true` is preserved.
--   * `reserved` stays out of the public contract. Unchanged.
--   * The view comment is corrected: it currently says "Stock is
--     customer-visible availability", which is the very claim this migration
--     makes false.
--
-- SAFETY
--   * Additive and idempotent. No table is touched, no row is read or written
--     by the migration itself, no data moves.
--   * Reversible: re-run the definition from 20260912100000 to drop the column.
--     The client (src/lib/store-availability.ts) falls back to `stock` when
--     `available` is absent, so a rollback degrades to the previous behaviour
--     rather than breaking.
--   * No grant changes are required — CREATE OR REPLACE VIEW preserves them.
--     They are re-asserted below only to make the intended privilege state
--     explicit and self-healing if a previous run dropped the view.
-- ============================================================================

create or replace view public.store_public_product_variants
  with (security_barrier = true) as
select v.id, v.product_id, v.package_id, v.sku, v.size, v.color,
       v.price_cents, v.stock, v.sort, v.gtin, v.mpn,
       -- Sellable units: what a customer can actually buy right now. Derived
       -- from the same predicate reserve_order_stock enforces, so the storefront
       -- and the reservation guard can no longer disagree.
       greatest(coalesce(v.stock, 0) - coalesce(v.reserved, 0), 0) as available
from public.product_variants v
where exists (select 1 from public.store_public_products p where p.id = v.product_id);

comment on view public.store_public_product_variants is
  'Public variant contract. `stock` is on-hand quantity; `available` is sellable units (stock - reserved) and is what the UI must read. `reserved` is not projected.';

-- HONEST LIMIT OF THIS BOUNDARY — read before assuming `reserved` is secret.
--
-- The view publishes `stock` and now `available`, and available = stock -
-- reserved. Therefore an observer can recover `reserved = stock - available`
-- exactly. Adding `available` therefore does NOT keep `reserved` confidential
-- in any cryptographic sense; it only stops the column being handed over
-- directly.
--
-- That is a deliberate, accepted trade-off, not an oversight:
--   * `available` is required for honest availability. Without it the
--     storefront advertises units already promised to other shoppers and the
--     reservation guard then refuses the add.
--   * `stock` must stay for existing consumers (merchant feed diffing, admin
--     previews); DROPPING a column from a public view is a breaking change that
--     would 400 every reader, which is a far worse failure than this.
--   * The residual signal — how many units are held by pending orders — is
--     low-sensitivity inventory-in-flight. It reveals no PII, no price, no
--     customer identity.
--
-- If that ever stops being acceptable, the fix is NOT to drop `available`; it
-- is to publish a COARSE band (in_stock / low / out_of_stock) instead of exact
-- integers, and to give up the "Only N left" counter. Recorded here so the next
-- reader does not have to rediscover the arithmetic.

-- Self-healing privileges: CREATE OR REPLACE preserves the existing grants, so
-- these are normally no-ops. They matter only if the view was dropped first.
grant select on public.store_public_product_variants to anon, authenticated;
grant select on public.store_public_product_variants to service_role;

notify pgrst, 'reload schema';
