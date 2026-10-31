-- Spec 028 R028-12: enforce product tier restrictions inside the authenticated
-- and service-role free-claim RPC. Forward-only replacement of the 20261009
-- definition; no live data is changed by this migration.
-- Existing paid-period membership resolution remains authoritative. Replays
-- recover an existing order only for the original holder, product and variant.
-- Apply with the owner-approved lock plan; test against target schema before use.
-- Rollback: restore the 20261009200100 function after first disabling restricted
-- free claims, because the older function does not enforce these restrictions.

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
SET search_path = pg_catalog, public, pg_temp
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
  _existing_claim public.free_claims%ROWTYPE;
  _restriction text;
  _required_rank integer;
  _actual_rank integer;
  _tier_name text;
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
  SELECT fc.* INTO _existing_claim
    FROM public.free_claims fc
   WHERE fc.idempotency_key = _idempotency_key;
  IF FOUND THEN
    -- A retry recovers an already completed claim, including after expiry. It
    -- must belong to the same holder and line before exposing a receipt token.
    IF _existing_claim.product_id IS DISTINCT FROM _product_id
       OR _existing_claim.variant_id IS DISTINCT FROM _variant_id THEN
      RAISE EXCEPTION 'FREE_CLAIM_IDEMPOTENCY_CONFLICT';
    END IF;
    IF _uid IS NOT NULL THEN
      IF _existing_claim.user_id IS DISTINCT FROM _uid OR _existing_claim.email_hash IS NOT NULL THEN
        RAISE EXCEPTION 'FREE_CLAIM_IDEMPOTENCY_CONFLICT';
      END IF;
    ELSE
      _email_norm := lower(btrim(COALESCE(_email, '')));
      IF _email_norm = '' OR _existing_claim.user_id IS NOT NULL OR
         _existing_claim.email_hash IS DISTINCT FROM encode(sha256(convert_to(_email_norm, 'UTF8')), 'hex') THEN
        RAISE EXCEPTION 'FREE_CLAIM_IDEMPOTENCY_CONFLICT';
      END IF;
    END IF;
    _existing_order := _existing_claim.order_id;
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

  -- The holder lock/count sequence relies on a fresh statement snapshot after
  -- waiting. Existing idempotent replays above perform no new claim and remain
  -- recoverable at any isolation level.
  IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed' THEN
    RAISE EXCEPTION 'FREE_CLAIM_ISOLATION_UNSUPPORTED';
  END IF;

  -- Product must exist, be purchasable/published, and be a free product.
  SELECT * INTO _product FROM public.products p WHERE p.id = _product_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  -- Legacy NULL or missing metadata means no restriction. A malformed
  -- explicit value cannot be silently treated as an unrestricted product.
  IF _product.metadata IS NOT NULL AND jsonb_typeof(_product.metadata) NOT IN ('object', 'null') THEN
    RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE';
  END IF;
  IF jsonb_typeof(_product.metadata) = 'object' AND _product.metadata ? 'tier_restriction' THEN
    IF jsonb_typeof(_product.metadata->'tier_restriction') IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE';
    END IF;
    _restriction := _product.metadata->>'tier_restriction';
  ELSE
    _restriction := 'none';
  END IF;
  _required_rank := CASE _restriction
    WHEN 'none' THEN 0 WHEN 'plus_only' THEN 1 WHEN 'pro_only' THEN 2 WHEN 'elite_only' THEN 3
    ELSE -1 END;
  IF _required_rank < 0 THEN RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE'; END IF;
  IF _required_rank > 0 THEN
    IF _uid IS NULL THEN RAISE EXCEPTION 'FREE_CLAIM_MEMBERSHIP_REQUIRED'; END IF;
    BEGIN
      -- The existing resolver is authoritative for status, expiry and tier.
      _tier_name := COALESCE(public.get_active_membership_tier(_uid)::text, 'free');
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE';
    END;
    _actual_rank := CASE _tier_name
      WHEN 'free' THEN 0 WHEN 'plus' THEN 1 WHEN 'pro' THEN 2 WHEN 'elite' THEN 3
      ELSE -1 END;
    IF _actual_rank < 0 THEN RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE'; END IF;
    IF _actual_rank < _required_rank THEN RAISE EXCEPTION 'FREE_CLAIM_MEMBERSHIP_REQUIRED'; END IF;
  END IF;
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

  -- Different idempotency keys for the same holder/product must serialize
  -- before counting claims. The two-int key space is separate from the
  -- bigint idempotency lock above; no raw guest email is used as a lock key.
  PERFORM pg_advisory_xact_lock(
    hashtext('free_claim_product:' || _product_id::text),
    hashtext(CASE WHEN _uid IS NOT NULL THEN 'user:' || _uid::text ELSE 'email:' || _email_hash END)
  );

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
  'Free-claim authority: validates product tier for new claims, binds idempotent recovery to the holder and line, and preserves the existing stock, boost, and entitlement flow.';

NOTIFY pgrst, 'reload schema';

COMMIT;
