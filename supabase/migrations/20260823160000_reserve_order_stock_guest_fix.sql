-- Guest checkout regression: reserve_order_stock raised ORDER_NOT_FOUND for
-- every guest order.
--
-- Bug (migration 20260821140000): the function detected a missing order with
--   SELECT user_id INTO _owner ...; IF _owner IS NULL THEN RAISE 'ORDER_NOT_FOUND'
-- But guest orders are created with user_id = NULL by design (guest-checkout.
-- functions.ts). So a perfectly valid guest order tripped ORDER_NOT_FOUND, the
-- caller then DELETED the pending order and failed checkout — guest checkout was
-- broken end to end.
--
-- Fix: detect a genuinely missing row with NOT FOUND (row existence), never by a
-- null owner. Guest orders (null owner) reserve normally; the owner check still
-- protects an authenticated user's own orders and is a no-op for null owners.
-- Everything else is an exact reproduction of 20260821140000.

CREATE OR REPLACE FUNCTION public.reserve_order_stock(_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  _uid uuid := auth.uid();
  _owner uuid;
  _already timestamptz;
BEGIN
  SELECT user_id, reservation_expires_at
    INTO _owner, _already
  FROM public.orders
  WHERE id = _order_id;

  -- Row existence — NOT a null-owner test (guest orders have a null owner).
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND';
  END IF;

  -- Authenticated callers may only reserve their OWN order. Guest orders have a
  -- null owner; a guest caller (auth.uid() null) is trusted (service_role /
  -- server context). A null owner is never an ownership violation.
  IF _uid IS NOT NULL AND _owner IS NOT NULL AND _owner <> _uid THEN
    RAISE EXCEPTION 'NOT_ORDER_OWNER';
  END IF;

  -- Idempotent retry guard: never double-reserve the same order.
  IF _already IS NOT NULL THEN
    RETURN;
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
       SET reserved = reserved + r.quantity
     WHERE id = r.variant_id
       AND (stock - reserved) >= r.quantity;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%', r.variant_id USING errcode = 'check_violation';
    END IF;
  END LOOP;

  UPDATE public.orders
     SET reservation_expires_at = now() + interval '30 minutes'
   WHERE id = _order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_order_stock(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.reserve_order_stock(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_order_stock(uuid) TO service_role;
