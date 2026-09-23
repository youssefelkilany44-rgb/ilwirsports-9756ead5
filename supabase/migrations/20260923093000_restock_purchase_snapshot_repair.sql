-- ============================================================================
-- RISK-D: restock eligibility follows the PURCHASE snapshot, not the live
-- catalogue (FORWARD-ONLY repair; the 16120000 body is NOT edited).
--
-- DEFECT (reproduced from the committed body): restock_order_items joins
-- order_items -> product_variants -> products and reads the CURRENT
-- products.product_kind / products.preorder. If an admin later flips a
-- product from physical to power_up (or toggles preorder), a refund restock
-- for stock that WAS decremented at purchase restores nothing (the live
-- catalogue says digital), or a digital line restores phantom stock. Stock
-- movement must be symmetric: the decrement path already prefers the
-- immutable commerce_quote line snapshot (inventory_policy='stock') and
-- falls back to the live catalogue only for legacy unsnapshotted orders.
-- The restock path must use the same authority in the same order.
--
-- REPAIR (this file, CREATE OR REPLACE — no applied body is touched):
--   * snapshot-first: a commerce_quote line with inventory_policy='stock'
--     for this variant restores, whatever the live catalogue says today.
--   * snapshot digital/preorder line: never restores (it never decremented).
--   * legacy orders (commerce_quote NULL): live-catalogue fallback, same as
--     the decrement trigger (physical + non-preorder restores; NULL kind
--     fails closed).
--   * mixed orders: per-line authority — a snapshotted stock line restores
--     even if the product is digital today; an unsnapshotted-legacy order
--     keeps the old behaviour line by line.
--
-- FORWARD-ONLY. CREATE OR REPLACE + grant/revoke re-asserted. No enum
-- changes. No destructive statements.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.restock_order_items(_order_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  r record;
  _restored integer := 0;
  _already boolean;
  _quote jsonb;
BEGIN
  -- This lock is the exactly-once boundary. It covers both the latch read and
  -- every variant increment for this order in the same transaction.
  SELECT stock_restored, commerce_quote
    INTO _already, _quote
    FROM public.orders
   WHERE id = _order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND';
  END IF;

  IF COALESCE(_already, false) THEN
    RETURN 0;
  END IF;

  FOR r IN
    SELECT oi.variant_id, oi.quantity, COALESCE(p.preorder, false) AS preorder,
           p.product_kind AS kind,
           -- Purchase-time authority: did THIS order's snapshot reserve
           -- stock for this variant? NULL when the order predates snapshots.
           EXISTS (
             SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
              WHERE line->>'variant_id' = oi.variant_id::text
                AND line->>'inventory_policy' = 'stock'
           ) AS snapshot_stock,
           EXISTS (
             SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
              WHERE line->>'variant_id' = oi.variant_id::text
           ) AS snapshot_known
      FROM public.order_items oi
      JOIN public.product_variants pv ON pv.id = oi.variant_id
      JOIN public.products p ON p.id = pv.product_id
     WHERE oi.order_id = _order_id
  LOOP
    IF _quote IS NOT NULL AND r.snapshot_known THEN
      -- Snapshotted line: the snapshot is the authority, not today's
      -- catalogue. Only a stock-policy line ever decremented, so only it
      -- restores. A snapshot digital/preorder line restores nothing even if
      -- the product is physical today (it never held stock).
      IF NOT r.snapshot_stock THEN
        CONTINUE;
      END IF;
    ELSE
      -- Legacy unsnapshotted order (or line): live-catalogue fallback, same
      -- as the decrement trigger — physical + non-preorder restores; NULL
      -- kind fails closed.
      IF r.preorder THEN
        CONTINUE;
      END IF;
      IF COALESCE(r.kind, '') <> 'physical' THEN
        CONTINUE;
      END IF;
    END IF;

    UPDATE public.product_variants
       SET stock = stock + r.quantity
     WHERE id = r.variant_id;
    _restored := _restored + 1;
  END LOOP;

  UPDATE public.orders
     SET stock_restored = true
   WHERE id = _order_id;

  RETURN _restored;
END
$function$;

REVOKE ALL ON FUNCTION public.restock_order_items(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restock_order_items(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- POST-APPLY VERIFICATION
--   -- a. snapshotted stock line restores even after the catalogue flips digital:
--   --    (fixture: order with commerce_quote lines[0]={variant_id,inventory_policy:'stock'},
--   --     products.product_kind='power_up') -> restock returns 1, stock +qty.
--   -- b. snapshotted digital line never restores, even if physical today.
--   -- c. legacy order (commerce_quote NULL), physical non-preorder -> restores.
--   -- d. legacy order, NULL kind -> skips (fail closed).
--
-- ROLLBACK: re-apply the body from
--   supabase/migrations/20260916120000_restock_order_items_physical_scope.sql.
-- ---------------------------------------------------------------------------
