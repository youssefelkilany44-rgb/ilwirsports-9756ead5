-- LES storefront v2 (Little Egypt Shop): public catalogue rails + variants,
-- public store settings projection, guest order lookup + WhatsApp order
-- creation, realtime membership. LES-scoped only: creates NEW LES-specific
-- objects and touches ONLY rows with store_slug='littleegyptshop'. ILWIR
-- checkout/quote/payment functions and ILWIR order flows are unchanged
-- (shared-commerce store_slug propagation is a separate, gated change).
--
-- Truth rules (LES playbooks): never invent prices/stock/delivery. Variants
-- mirror the owner-set product price; stock stays 0 (made-to-order; stock is
-- managed in Admin once real quantities exist).
--
-- NOTE (runbook): apply manually in the Lovable SQL editor; GitHub pushes do
-- not auto-apply migrations. Forward-only + idempotent.

BEGIN;
SET LOCAL lock_timeout = '8s';

-- ==========================================================================
-- 1. Variant backfill for LES products (finish_options x size_options).
--    product_variants has no image/is_active columns; finish maps to
--    `color`, size option maps to `size`. price_cents mirrors the product
--    price (owner-set); stock 0 = made-to-order (no invented stock).
-- ==========================================================================
INSERT INTO public.product_variants (product_id, sku, size, color, stock, price_cents, sort)
SELECT p.id,
       p.slug || '-' || f.finish || '-' || s.sz,
       s.sz,
       f.finish,
       0,
       p.price_cents,
       row_number() OVER (PARTITION BY p.id ORDER BY f.finish, s.sz)
FROM public.products p
CROSS JOIN LATERAL jsonb_array_elements_text(
  COALESCE(p.metadata #> '{les,finish_options}', '[]'::jsonb)) AS f(finish)
CROSS JOIN LATERAL jsonb_array_elements_text(
  COALESCE(p.metadata #> '{les,size_options}', '["custom"]'::jsonb)) AS s(sz)
WHERE p.store_slug = 'littleegyptshop'
  AND p.metadata #> '{les,finish_options}' IS NOT NULL
ON CONFLICT (sku) DO NOTHING;

-- ==========================================================================
-- 2. les_public_products v2: same projection + payment_rails + variants.
--    Public UI reads real variant ids, per-variant prices and stock, and
--    enabled payment rails without touching base products RLS.
-- ==========================================================================
CREATE OR REPLACE VIEW public.les_public_products WITH (security_barrier = true) AS
 SELECT id, slug, title, description, price_cents, compare_at_price_cents,
    currency, club_id, collection_id, is_active, status, publish_at, preorder,
    drop_at, sort, spin_frames, early_access_until, upsell_product_id,
    video_url, video_poster_url, video_aspect, video_width, video_height,
    unlock_level, faq, pillars, primary_media, product_kind, catalog_visible,
    thumb_url, created_at, updated_at,
    store_public_product_metadata(metadata, product_kind) AS metadata,
    customer_input_schema,
    fulfillment_type, billing_model, inventory_policy, delivery_method,
    payment_policy, external_url, requires_package, free_claim_limit,
    download_limit,
    payment_rails,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', v.id, 'sku', v.sku, 'size', v.size, 'color', v.color,
        'price_cents', v.price_cents, 'stock', v.stock, 'sort', v.sort)
        ORDER BY v.sort)
      FROM public.product_variants v
      WHERE v.product_id = p.id
    ), '[]'::jsonb) AS variants
   FROM public.products p
  WHERE is_active = true
    AND status = 'published'::store_entity_status
    AND archived_at IS NULL
    AND draft_of IS NULL
    AND (publish_at IS NULL OR publish_at <= now())
    AND catalog_visible = true
    AND store_slug = 'littleegyptshop';

COMMENT ON VIEW public.les_public_products IS
  'Little Egypt Shop public catalogue (store_slug=littleegyptshop). Published + catalog-visible rows, with payment_rails and product_variants aggregated for the public storefront.';

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.les_public_products FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.les_public_products TO anon, authenticated;

-- ==========================================================================
-- 3. Public store settings projection (excludes updated_by). Base table RLS
--    allows authenticated reads only; this view is the storefront-safe read.
-- ==========================================================================
CREATE OR REPLACE VIEW public.les_public_store_settings WITH (security_barrier = true) AS
 SELECT key, value, updated_at
   FROM public.les_store_settings;

COMMENT ON VIEW public.les_public_store_settings IS
  'Public Little Egypt Shop settings (key/value/updated_at only; no updated_by).';

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.les_public_store_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.les_public_store_settings TO anon, authenticated;

-- Seed the confirmed WhatsApp Business number (Yusuf, 2026-12-09) if unset.
INSERT INTO public.les_store_settings (key, value)
VALUES ('whatsapp_number', '"60172242624"'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ==========================================================================
-- 4. Public guest order lookup (service_role only; the server function
--    rate-limits callers). Returns the matched LES order summary ONLY when
--    BOTH the order reference AND a normalized phone/email match, so the
--    form cannot enumerate orders or leak PII.
-- ==========================================================================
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

-- ==========================================================================
-- 5. LES WhatsApp order creation (service_role only; the server function
--    rate-limits callers). Creates a REAL pending order with
--    store_slug='littleegyptshop' and payment_method='whatsapp'. All money
--    math is re-computed here from base tables (never trusted from the
--    client); shipping reads les_shipping_rates. The order_items totals
--    trigger reads ILWIR shipping_rates, so the final UPDATE restates
--    subtotal/shipping/total from LES rates inside the same transaction.
-- ==========================================================================
CREATE OR REPLACE FUNCTION public.les_create_whatsapp_order_v1(
  _guest_email text,
  _guest_token uuid,
  _shipping_name text,
  _shipping_phone text,
  _shipping_address text,
  _shipping_city text,
  _shipping_postcode text,
  _shipping_country text,
  _delivery_method text,
  _notes text,
  _lines jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order_id uuid;
  v_subtotal int := 0;
  v_shipping int := 0;
  v_country text := upper(btrim(COALESCE(_shipping_country, 'MY')));
  v_rate public.les_shipping_rates%ROWTYPE;
  v_line jsonb;
  v_product public.products%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_unit int;
  v_qty int;
  v_label text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service_role_required' USING ERRCODE = '42501';
  END IF;
  IF _guest_email IS NULL OR btrim(_guest_email) = '' THEN
    RAISE EXCEPTION 'guest_email_required';
  END IF;
  IF _guest_token IS NULL THEN
    RAISE EXCEPTION 'guest_token_required';
  END IF;
  IF _lines IS NULL OR jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) = 0 THEN
    RAISE EXCEPTION 'order_lines_required';
  END IF;
  IF COALESCE(_delivery_method, 'delivery') = 'delivery'
     AND (btrim(COALESCE(_shipping_address, '')) = ''
          OR btrim(COALESCE(_shipping_city, '')) = ''
          OR btrim(COALESCE(_shipping_postcode, '')) = '') THEN
    RAISE EXCEPTION 'shipping_address_required';
  END IF;

  INSERT INTO public.orders (
    user_id, status, payment_method, currency, store_slug,
    guest_email, guest_token, guest_expires_at,
    shipping_name, shipping_phone, shipping_address,
    shipping_city, shipping_postcode, shipping_country, notes
  ) VALUES (
    NULL, 'pending'::order_status, 'whatsapp', 'MYR', 'littleegyptshop',
    lower(btrim(_guest_email)), _guest_token, now() + interval '30 days',
    btrim(COALESCE(_shipping_name, '')), btrim(COALESCE(_shipping_phone, '')),
    NULLIF(btrim(COALESCE(_shipping_address, '')), ''),
    NULLIF(btrim(COALESCE(_shipping_city, '')), ''),
    NULLIF(btrim(COALESCE(_shipping_postcode, '')), ''),
    v_country, NULLIF(btrim(COALESCE(_notes, '')), '')
  )
  RETURNING id INTO v_order_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(_lines)
  LOOP
    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_line ->> 'product_id')::uuid
      AND store_slug = 'littleegyptshop'
      AND is_active = true
      AND status = 'published'::store_entity_status
      AND archived_at IS NULL
      AND catalog_visible = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'product_unavailable:%', v_line ->> 'product_id';
    END IF;
    IF COALESCE((v_product.payment_rails ->> 'whatsapp')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'whatsapp_rail_disabled:%', v_product.slug;
    END IF;

    v_qty := GREATEST(1, COALESCE((v_line ->> 'quantity')::int, 1));
    v_unit := v_product.price_cents;
    v_label := NULL;

    IF v_line ? 'variant_id' AND v_line ->> 'variant_id' IS NOT NULL THEN
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE id = (v_line ->> 'variant_id')::uuid
        AND product_id = v_product.id;
      IF FOUND THEN
        v_unit := COALESCE(v_variant.price_cents, v_product.price_cents);
        v_label := concat_ws(' / ', NULLIF(v_variant.color, ''), NULLIF(v_variant.size, ''));
      END IF;
    END IF;
    IF v_line ? 'custom_label' AND btrim(COALESCE(v_line ->> 'custom_label', '')) <> '' THEN
      v_label := concat_ws(' / ', v_label, left(btrim(v_line ->> 'custom_label'), 200));
    END IF;

    IF v_variant.id IS NULL THEN
      SELECT * INTO v_variant
      FROM public.product_variants v2
      WHERE v2.product_id = v_product.id
      ORDER BY v2.sort
      LIMIT 1;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'product_variant_missing:%', v_product.slug;
      END IF;
    END IF;

    INSERT INTO public.order_items (order_id, variant_id, product_title, variant_label, unit_price_cents, quantity)
    VALUES (v_order_id, v_variant.id, v_product.title, v_label, v_unit, v_qty);
    v_subtotal := v_subtotal + v_unit * v_qty;
  END LOOP;

  IF COALESCE(_delivery_method, 'delivery') = 'pickup' THEN
    v_shipping := 0;
  ELSE
    SELECT * INTO v_rate FROM public.les_shipping_rates WHERE region = v_country;
    IF NOT FOUND THEN
      SELECT * INTO v_rate FROM public.les_shipping_rates WHERE region = 'MY';
    END IF;
    IF FOUND THEN
      IF v_rate.free_above_cents IS NOT NULL AND v_subtotal >= v_rate.free_above_cents THEN
        v_shipping := 0;
      ELSE
        v_shipping := v_rate.rate_cents;
      END IF;
    END IF;
  END IF;

  -- The order_items totals trigger recomputed totals with ILWIR
  -- shipping_rates on each item insert; restate LES totals authoritatively.
  UPDATE public.orders
  SET subtotal_cents = v_subtotal,
      shipping_cents = v_shipping,
      total_cents = v_subtotal + v_shipping
  WHERE id = v_order_id;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_ref', upper(left(v_order_id::text, 8)),
    'subtotal_cents', v_subtotal,
    'shipping_cents', v_shipping,
    'total_cents', v_subtotal + v_shipping,
    'currency', 'MYR',
    'guest_token', _guest_token
  );
END $$;

REVOKE ALL ON FUNCTION public.les_create_whatsapp_order_v1(text, uuid, text, text, text, text, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.les_create_whatsapp_order_v1(text, uuid, text, text, text, text, text, text, text, text, jsonb) TO service_role;

-- ==========================================================================
-- 6. Realtime publication membership (idempotent).
-- ==========================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'product_variants') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.product_variants';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.orders';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'les_shipping_rates') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.les_shipping_rates';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'les_store_settings') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.les_store_settings';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
