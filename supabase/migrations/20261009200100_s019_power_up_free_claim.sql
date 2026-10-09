-- Spec 019 T105 / FR-019-04 — the free-claim rail activates power-up boosts,
-- and refuses a guest claim of a power_up.
--
-- Forward-only, idempotent `CREATE OR REPLACE` of public.claim_free_product(...).
-- The signature, SECURITY DEFINER mode, `SET search_path`, grants and comments are
-- IDENTICAL to the definition in 20261003102000_free_claim_rail.sql (the later of
-- the two definitions; 20261003101000 is older). The body is copied verbatim from
-- that file with exactly TWO additions:
--
--   (a) `PERFORM public.activate_xp_boosts_for_order(_order_id);` immediately
--       after the `INSERT INTO public.order_items` statement. The free rail
--       inserts the order already `paid` BEFORE its items exist, so the
--       `orders_activate_xp_boosts` AFTER UPDATE OF status trigger never fires
--       here. This mirrors the existing explicit
--       `PERFORM public.grant_product_entitlements_for_order(_order_id);` call
--       the rail already makes for digital entitlements.
--   (b) Before the `INSERT INTO public.orders`, a guest power_up claim is
--       refused: `IF _uid IS NULL AND _product.product_kind = 'power_up' THEN
--       RAISE EXCEPTION 'POWER_UP_REQUIRES_ACCOUNT'; END IF;`. A boost belongs
--       to a signed-in user; `activate_xp_boosts_for_order` would silently
--       no-op for a NULL user_id, which is not acceptable.
--
-- Rejected (see tasks.md "Phase B lead corrections" #1): an
-- `AFTER INSERT OR UPDATE OF status` trigger on `orders`. It would fire before
-- the item exists, and an `AFTER INSERT ON order_items` trigger would run on
-- every item insert while `activate_xp_boosts_for_order` returns early once an
-- xp_boosts row exists for the order — a later power-up item would be skipped.
-- The paid checkout path is unchanged; `orders_activate_xp_boosts` still covers
-- it. Do not edit applied migrations.
--
-- Grants nothing to anon. Forward-only. Idempotent.
--
-- ROLLBACK: re-apply the body from 20261003102000_free_claim_rail.sql.

BEGIN;

SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.claim_free_product(
  _product_id uuid,
  _variant_id uuid,
  _email text,
  _shipping jsonb,
  _idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _email_norm text;
  _email_hash text;
  _product public.products%ROWTYPE;
  _variant public.product_variants%ROWTYPE;
  _unit bigint;
  _limit int;
  _used int;
  _stock_managed boolean;
  _existing_order uuid;
  _claim_id uuid;
  _order_id uuid;
  _entitlement_ids jsonb;
  _guest_token uuid;
BEGIN
  IF _idempotency_key IS NULL OR btrim(_idempotency_key) = '' THEN
    RAISE EXCEPTION 'FREE_CLAIM_IDEMPOTENCY_REQUIRED';
  END IF;

  -- Serialize retries of the SAME key inside the transaction, so a concurrent
  -- duplicate can never create a second order (the UNIQUE constraint is the backstop).
  PERFORM pg_advisory_xact_lock(hashtextextended('free_claim:' || _idempotency_key, 15030));

  -- Idempotency FIRST: a repeat returns the FIRST result, never a new order.
  SELECT fc.order_id INTO _existing_order
    FROM public.free_claims fc
   WHERE fc.idempotency_key = _idempotency_key;
  IF FOUND THEN
    -- Phase C (C5): a guest replay gets its receipt token back too.
    SELECT o.guest_token INTO _guest_token FROM public.orders o
     WHERE o.id = _existing_order AND o.user_id IS NULL;
    RETURN jsonb_build_object(
      'order_id', _existing_order,
      'guest_token', _guest_token,
      'entitlement_ids', COALESCE(
        (SELECT jsonb_agg(pe.id) FROM public.product_entitlements pe
          WHERE pe.order_id = _existing_order), '[]'::jsonb));
  END IF;

  -- Product must exist, be purchasable/published, and be a free product.
  SELECT * INTO _product FROM public.products p WHERE p.id = _product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  IF _product.is_active IS NOT TRUE
     OR _product.status IS DISTINCT FROM 'published'
     OR _product.catalog_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'PRODUCT_UNAVAILABLE';
  END IF;
  IF _product.billing_model IS DISTINCT FROM 'free' THEN
    RAISE EXCEPTION 'FREE_CLAIM_NOT_FREE';
  END IF;

  SELECT * INTO _variant
    FROM public.product_variants v
   WHERE v.id = _variant_id AND v.product_id = _product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;

  -- SERVER-side recompute from stored prices. Never trust a client amount.
  _unit := COALESCE(_variant.price_cents, _product.price_cents);
  IF _unit IS NULL OR _unit <> 0 THEN
    RAISE EXCEPTION 'FREE_CLAIM_NOT_FREE';
  END IF;
  -- total = unit_price * 1 + shipping(0) = 0.

  -- Holder identity: authenticated → user_id; guest → email_hash only.
  IF _uid IS NOT NULL THEN
    _email_hash := NULL;
  ELSE
    _email_norm := lower(btrim(COALESCE(_email, '')));
    IF _email_norm = '' THEN RAISE EXCEPTION 'FREE_CLAIM_EMAIL_REQUIRED'; END IF;
    _email_hash := encode(sha256(convert_to(_email_norm, 'UTF8')), 'hex');
  END IF;

  -- Per-user / per-email limit (products.free_claim_limit, default 1).
  _limit := COALESCE(_product.free_claim_limit, 1);
  IF _uid IS NOT NULL THEN
    SELECT count(*) INTO _used FROM public.free_claims fc
     WHERE fc.product_id = _product_id AND fc.user_id = _uid;
  ELSE
    SELECT count(*) INTO _used FROM public.free_claims fc
     WHERE fc.product_id = _product_id AND fc.user_id IS NULL AND fc.email_hash = _email_hash;
  END IF;
  IF _used >= _limit THEN RAISE EXCEPTION 'FREE_CLAIM_LIMIT'; END IF;

  -- Atomic stock decrement — SAME availability predicate as reserve_order_stock.
  _stock_managed := (_product.product_kind = 'physical' AND NOT COALESCE(_product.preorder, false));
  IF _stock_managed THEN
    UPDATE public.product_variants
       SET stock = stock - 1
     WHERE id = _variant_id AND (stock - reserved) >= 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'OUT_OF_STOCK'; END IF;
  END IF;

  -- Spec 019 T105 (b): a power_up boost belongs to a signed-in user. A guest
  -- claim is refused here, at claim time, with a field-named error — never a
  -- silent no-op (activate_xp_boosts_for_order returns early for a NULL user).
  IF _uid IS NULL AND _product.product_kind = 'power_up' THEN
    RAISE EXCEPTION 'POWER_UP_REQUIRES_ACCOUNT';
  END IF;

  -- Order already `paid`, `payment_mode='free'`. The T020 grant trigger fires on
  -- UPDATE only, so the entitlement is granted explicitly below.
  INSERT INTO public.orders
    (user_id, status, currency, payment_mode, subtotal_cents, shipping_cents, total_cents,
     shipping_name, shipping_phone, shipping_address, shipping_city, shipping_postcode,
     shipping_country, guest_email, guest_token, guest_expires_at)
  VALUES
    (_uid, 'paid', COALESCE(_product.currency, 'MYR'), 'free', 0, 0, 0,
     NULLIF(btrim(COALESCE(_shipping->>'name', '')), ''),
     NULLIF(btrim(COALESCE(_shipping->>'phone', '')), ''),
     NULLIF(btrim(COALESCE(_shipping->>'address', '')), ''),
     NULLIF(btrim(COALESCE(_shipping->>'city', '')), ''),
     NULLIF(btrim(COALESCE(_shipping->>'postcode', '')), ''),
     COALESCE(NULLIF(btrim(COALESCE(_shipping->>'country', '')), ''), 'MY'),
     CASE WHEN _uid IS NULL THEN _email_norm ELSE NULL END,
     -- Phase C (C5): a guest claim carries the same unguessable receipt token a
     -- guest paid order does (30 days, commerce-order.server.ts convention), so
     -- the guest download route (orders.guest_token) can serve a free PDF.
     CASE WHEN _uid IS NULL THEN gen_random_uuid() ELSE NULL END,
     CASE WHEN _uid IS NULL THEN now() + interval '30 days' ELSE NULL END)
  RETURNING id, guest_token INTO _order_id, _guest_token;

  INSERT INTO public.order_items
    (order_id, variant_id, product_title, variant_label, unit_price_cents, quantity,
     line_key, customer_input_snapshot)
  VALUES
    (_order_id, _variant_id, _product.title,
     NULLIF(concat_ws(' / ', _variant.size, _variant.color), ''),
     0, 1, '', NULL);

  -- Spec 019 T105 (a): the order was inserted already `paid`, so the
  -- orders_activate_xp_boosts AFTER UPDATE OF status trigger does not fire.
  -- Activate boosts explicitly, exactly as the entitlement grant is called below.
  PERFORM public.activate_xp_boosts_for_order(_order_id);

  INSERT INTO public.free_claims
    (product_id, variant_id, user_id, email_hash, idempotency_key, order_id)
  VALUES
    (_product_id, _variant_id, _uid, _email_hash, _idempotency_key, _order_id)
  RETURNING id INTO _claim_id;

  -- Digital line → entitlement via the T020 function (documented contract).
  PERFORM public.grant_product_entitlements_for_order(_order_id);

  SELECT COALESCE(jsonb_agg(pe.id), '[]'::jsonb) INTO _entitlement_ids
    FROM public.product_entitlements pe
   WHERE pe.order_id = _order_id;

  RETURN jsonb_build_object('order_id', _order_id, 'entitlement_ids', _entitlement_ids,
                            'guest_token', _guest_token);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_free_product(uuid, uuid, text, jsonb, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_free_product(uuid, uuid, text, jsonb, text)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.claim_free_product(uuid, uuid, text, jsonb, text) IS
  'Server-recomputed MYR 0 claim: idempotent per key, per-user/email limit, atomic stock decrement reusing the paid reservation predicate, digital entitlement via grant_product_entitlements_for_order, and (Spec 019) explicit power-up boost activation; a guest power_up claim is refused with POWER_UP_REQUIRES_ACCOUNT.';

NOTIFY pgrst, 'reload schema';

COMMIT;
