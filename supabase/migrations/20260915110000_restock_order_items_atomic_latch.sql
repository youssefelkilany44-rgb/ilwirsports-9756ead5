-- Atomic restock latch for the explicit admin cancel/refund path.
--
-- The original RPC used a boolean latch without locking the order row. Two
-- concurrent staff requests could both observe false and increment stock
-- twice. The order-row lock below serializes every restock attempt for one
-- order; the second caller observes true and returns zero.
--
-- OWNER_APPLY_REQUIRED: authored for the reviewed release candidate and must
-- be applied through the approved Supabase/Lovable path.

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
    SELECT oi.variant_id, oi.quantity, COALESCE(p.preorder, false) AS preorder
      FROM public.order_items oi
      JOIN public.product_variants pv ON pv.id = oi.variant_id
      JOIN public.products p ON p.id = pv.product_id
     WHERE oi.order_id = _order_id
  LOOP
    IF r.preorder THEN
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
