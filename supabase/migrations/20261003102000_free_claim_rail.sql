-- 015 T030 — Free-claim rail (FR-D01/FR-D02/FR-D03/FR-D04).
--
-- Forward-only, idempotent. Adds `public.free_claims` and the SECURITY DEFINER
-- RPC `public.claim_free_product(...)` so a MYR 0 order completes WITHOUT ever
-- calling HitPay (`commerce-payment.server.ts` never sees it). Server recomputes
-- the price from the STORED product/variant prices; no client amount is trusted.
--
-- Reuse, not a second path:
--   * Stock is decremented with the SAME availability predicate the paid path
--     reserves with — `reserve_order_stock` (20260906112000) does
--     `reserved = reserved + qty WHERE (stock - reserved) >= qty`; the free rail
--     goes straight to `paid`, so the single equivalent guarded write is
--     `stock = stock - qty WHERE (stock - reserved) >= qty`. The managed-line
--     predicate is the paid path's too: `product_kind = 'physical' AND NOT preorder`.
--     `reserved` is left untouched (nothing was ever held).
--   * Digital lines are granted through the T020 function
--     `grant_product_entitlements_for_order` (20261003101000) — the free rail
--     inserts an already-`paid` order (the AFTER UPDATE OF status trigger does not
--     fire on INSERT) and calls that RPC directly, exactly as T020 documents.
--
-- payment_mode: the applied CHECK (20260828120000) allowed only ('live','sandbox').
-- 'free' was NOT permitted, so this migration DROPS and re-adds
-- `orders_payment_mode_check` including 'free' (documented in T030.md).
--
-- Identity: an authenticated caller uses `auth.uid()`; a guest (no user) must pass
-- an email and only `email_hash = encode(sha256(convert_to(lower(btrim(email)),
-- 'UTF8')),'hex')` is stored — built-in sha256, NOT pgcrypto (T020 established that).
--
-- Harness column discovery uses pg_attribute on regclass with an `auth.sessions`
-- decoy (auth.sessions shadows `sessions` and carries `status`), never
-- information_schema by table_name.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- 1) free_claims — one row per claim; the idempotency key is the retry anchor.
CREATE TABLE IF NOT EXISTS public.free_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  -- Exactly one holder identity: user_id (signed-in) OR email_hash (guest).
  user_id uuid,
  email_hash text,
  idempotency_key text NOT NULL,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT free_claims_idempotency_key_uniq UNIQUE (idempotency_key),
  CONSTRAINT free_claims_holder_chk
    CHECK ((user_id IS NOT NULL) <> (email_hash IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS free_claims_product_user_idx
  ON public.free_claims (product_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS free_claims_product_email_idx
  ON public.free_claims (product_id, email_hash) WHERE email_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS free_claims_order_idx
  ON public.free_claims (order_id);

-- 2) RLS: owner-SELECT only; the RPC is the only writer. No client INSERT.
ALTER TABLE public.free_claims ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.free_claims FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.free_claims TO authenticated;
GRANT ALL ON public.free_claims TO service_role;

DROP POLICY IF EXISTS "free_claims owner read" ON public.free_claims;
CREATE POLICY "free_claims owner read" ON public.free_claims
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- 3) payment_mode CHECK: the applied constraint did not allow 'free'.
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_mode_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_mode_check
  CHECK (payment_mode IS NULL OR payment_mode IN ('live', 'sandbox', 'free'));

-- 4) The free-claim RPC.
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

COMMENT ON TABLE public.free_claims IS
  'Free-claim rail (FR-D01/D02): idempotency_key is unique; the SECURITY DEFINER claim_free_product RPC is the only writer. Owner-select RLS, no client INSERT.';
COMMENT ON FUNCTION public.claim_free_product(uuid, uuid, text, jsonb, text) IS
  'Server-recomputed MYR 0 claim: idempotent per key, per-user/email limit, atomic stock decrement reusing the paid reservation predicate, digital entitlement via grant_product_entitlements_for_order.';

NOTIFY pgrst, 'reload schema';

COMMIT;
