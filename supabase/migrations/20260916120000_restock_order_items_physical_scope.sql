-- Physical-only scope for the explicit restock RPC.
--
-- FINDING (audited 2026-09-16, ILWIR SPORTS store release completion):
-- public.restock_order_items incremented product_variants.stock for every
-- NON-PREORDER line of the order, regardless of product kind. Reservation
-- (reserve_commerce_quote_stock / reserve_order_stock) and the paid-decrement
-- trigger both scope to stock-policy / physical lines only: power_up lines
-- carry inventory_policy='digital' and are never reserved and never
-- decremented. A staff opt-in restock on a power_up (digital XP boost) order
-- therefore wrote phantom stock onto a digital variant whose sellable count
-- is meaningless — a fake physical restock.
--
-- This migration re-creates the RPC with the same atomic order-row latch and
-- the same least-privilege grants, plus a physical-kind gate that mirrors the
-- reserve/release scope: only product_kind='physical' AND non-preorder lines
-- restore stock. Legacy rows with a NULL kind fail closed (skipped), exactly
-- like the paid-decrement trigger already skips them.
--
-- OWNER_APPLY_REQUIRED: authored for the reviewed release candidate and must
-- be applied through the approved Supabase/Lovable path. Forward-only and
-- idempotent (CREATE OR REPLACE + grant/revoke re-asserted).

DO $$
BEGIN
  IF to_regclass('public.orders') IS NULL
     OR to_regclass('public.order_items') IS NULL
     OR to_regclass('public.product_variants') IS NULL
     OR to_regclass('public.products') IS NULL THEN
    RAISE EXCEPTION 'restock preflight failed: commerce tables are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'orders'
       AND column_name = 'stock_restored'
  ) THEN
    RAISE EXCEPTION 'restock preflight failed: orders.stock_restored is missing; apply 20260824090000 first';
  END IF;
END
$$;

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
BEGIN
  -- This lock is the exactly-once boundary. It covers both the latch read and
  -- every variant increment for this order in the same transaction.
  SELECT stock_restored
    INTO _already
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
           p.product_kind AS kind
      FROM public.order_items oi
      JOIN public.product_variants pv ON pv.id = oi.variant_id
      JOIN public.products p ON p.id = pv.product_id
     WHERE oi.order_id = _order_id
  LOOP
    IF r.preorder THEN
      CONTINUE;
    END IF;
    -- Physical-only scope: digital power_up lines were never reserved and
    -- never decremented, so restoring them would invent stock. NULL kinds
    -- (legacy rows) fail closed, mirroring the paid-decrement trigger.
    IF COALESCE(r.kind, '') <> 'physical' THEN
      CONTINUE;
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
