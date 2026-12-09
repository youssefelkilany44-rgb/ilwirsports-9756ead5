-- LES: return guest_token from the guest order lookup so the result row can open
-- its receipt. Same matching rules and the same service_role guard as before.
CREATE OR REPLACE FUNCTION public.les_lookup_guest_order_v1(_order_ref text, _contact text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_contact text := lower(btrim(COALESCE(_contact, '')));
  v_ref text := upper(btrim(COALESCE(_order_ref, '')));
  v_items jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service_role_required' USING ERRCODE = '42501';
  END IF;
  IF v_ref = '' OR v_contact = '' THEN RETURN NULL; END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE store_slug = 'littleegyptshop'
    AND upper(left(id::text, 8)) = v_ref
    AND (
      lower(COALESCE(guest_email, '')) = v_contact
      OR regexp_replace(COALESCE(shipping_phone, ''), '\D', '', 'g')
         = regexp_replace(v_contact, '\D', '', 'g')
    )
  ORDER BY created_at DESC
  LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_title', oi.product_title, 'variant_label', oi.variant_label,
    'unit_price_cents', oi.unit_price_cents, 'quantity', oi.quantity)
    ORDER BY oi.id), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_ref', upper(left(v_order.id::text, 8)),
    'guest_token', v_order.guest_token,
    'status', v_order.status,
    'payment_method', v_order.payment_method,
    'subtotal_cents', v_order.subtotal_cents,
    'shipping_cents', v_order.shipping_cents,
    'total_cents', v_order.total_cents,
    'currency', v_order.currency,
    'created_at', v_order.created_at,
    'items', v_items
  );
END $$;

REVOKE ALL ON FUNCTION public.les_lookup_guest_order_v1(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.les_lookup_guest_order_v1(text, text) TO service_role;
