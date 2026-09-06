-- Spec 006 CK-01/CK-06. Apply only after owner review; does not reprice history.
BEGIN;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS commerce_quote jsonb;

CREATE TABLE IF NOT EXISTS public.commerce_welcome_claims (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id),
  claimed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.commerce_welcome_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commerce_welcome_claims FROM anon, authenticated;
GRANT SELECT ON public.commerce_welcome_claims TO authenticated;
GRANT ALL ON public.commerce_welcome_claims TO service_role;
DROP POLICY IF EXISTS commerce_welcome_read_own ON public.commerce_welcome_claims;
CREATE POLICY commerce_welcome_read_own ON public.commerce_welcome_claims
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- The old trigger remains authoritative only for legacy, unsnapshotted orders.
DROP TRIGGER IF EXISTS trg_orders_discount_recompute ON public.orders;
CREATE TRIGGER trg_orders_discount_recompute BEFORE UPDATE ON public.orders
  FOR EACH ROW WHEN (NEW.commerce_quote IS NULL)
  EXECUTE FUNCTION public.orders_discount_change_recompute();

CREATE OR REPLACE FUNCTION public.guard_commerce_quote()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.commerce_quote IS NOT NULL THEN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'COMMERCE_ORDER_SERVER_ONLY'; END IF;
    IF NEW.commerce_quote IS DISTINCT FROM OLD.commerce_quote OR
       ROW(NEW.user_id, NEW.guest_token, NEW.guest_email, NEW.payment_mode, NEW.discount_code_id,
           NEW.subtotal_cents, NEW.total_cents, NEW.shipping_cents, NEW.currency,
           NEW.member_tier_snapshot, NEW.member_discount_pct, NEW.member_discount_cents,
           NEW.bundle_discount_cents, NEW.signup_discount_cents, NEW.signup_discount_pct,
           NEW.volume_discount_cents, NEW.reward_percent, NEW.reward_amount_cents,
           NEW.reward_free_shipping, NEW.reward_code, NEW.shipping_country)
       IS DISTINCT FROM
       ROW(OLD.user_id, OLD.guest_token, OLD.guest_email, OLD.payment_mode, OLD.discount_code_id,
           OLD.subtotal_cents, OLD.total_cents, OLD.shipping_cents, OLD.currency,
           OLD.member_tier_snapshot, OLD.member_discount_pct, OLD.member_discount_cents,
           OLD.bundle_discount_cents, OLD.signup_discount_cents, OLD.signup_discount_pct,
           OLD.volume_discount_cents, OLD.reward_percent, OLD.reward_amount_cents,
           OLD.reward_free_shipping, OLD.reward_code, OLD.shipping_country) THEN
      RAISE EXCEPTION 'COMMERCE_QUOTE_IMMUTABLE';
    END IF;
  ELSIF NEW.commerce_quote IS NOT NULL AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_SERVER_ONLY';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zz_commerce_quote_guard ON public.orders;
CREATE TRIGGER zz_commerce_quote_guard BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_commerce_quote();

CREATE OR REPLACE FUNCTION public.guard_quoted_order_items()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _old_order uuid; _new_order uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN _old_order := OLD.order_id; END IF;
  IF TG_OP <> 'DELETE' THEN _new_order := NEW.order_id; END IF;
  -- Same order lock as finalization: an item cannot slip in after its snapshot.
  PERFORM id FROM public.orders WHERE id IN (_old_order, _new_order) ORDER BY id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.orders WHERE id IN (_old_order, _new_order)
    AND (commerce_quote IS NOT NULL OR reservation_expires_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_ITEMS_IMMUTABLE';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_quoted_order_items ON public.order_items;
CREATE TRIGGER guard_quoted_order_items BEFORE INSERT OR UPDATE OR DELETE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_quoted_order_items();

CREATE OR REPLACE FUNCTION public.finalize_commerce_quote(_order_id uuid, _quote jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _order public.orders%ROWTYPE;
  _subtotal bigint;
  _eligible bigint;
  _product_discount bigint;
  _order_discount bigint;
  _shipping bigint;
  _shipping_discount bigint;
  _tax bigint;
  _total bigint;
  _promo_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'COMMERCE_QUOTE_SERVER_ONLY'; END IF;
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF _order.commerce_quote IS NOT NULL THEN
    IF _order.commerce_quote <> _quote THEN RAISE EXCEPTION 'COMMERCE_QUOTE_IMMUTABLE'; END IF;
    RETURN _order.commerce_quote;
  END IF;
  IF _order.status <> 'pending' OR _order.reservation_released OR _order.reservation_expires_at IS NOT NULL THEN
    RAISE EXCEPTION 'COMMERCE_ORDER_NOT_PAYABLE';
  END IF;
  IF _quote->>'quote_version' IS DISTINCT FROM '2026-09-06.1' OR
     COALESCE(_quote->>'quote_hash', '') !~ '^[a-f0-9]{64}$' OR
     jsonb_typeof(_quote->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(_quote->'lines') = 0 OR
     jsonb_typeof(_quote->'order_discounts') IS DISTINCT FROM 'array' OR jsonb_array_length(_quote->'order_discounts') > 1 OR
     jsonb_typeof(_quote->'product_discounts') IS DISTINCT FROM 'array' OR
     jsonb_typeof(_quote->'shipping_discounts') IS DISTINCT FROM 'array' OR
     _quote->>'currency' IS DISTINCT FROM _order.currency THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_INVALID';
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
      GROUP BY line->>'variant_id' HAVING COUNT(*) > 1) OR
     EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
      WHERE COALESCE((line->>'quantity')::int, 0) NOT BETWEEN 1 AND 100 OR
      COALESCE((line->>'unit_price_cents')::bigint, -1) < 0 OR
      COALESCE(line->>'inventory_policy', '') NOT IN ('stock', 'preorder', 'digital') OR
      (line->>'base_line_cents')::bigint IS DISTINCT FROM (line->>'quantity')::bigint * (line->>'unit_price_cents')::bigint OR
      COALESCE((line->>'product_discount_cents')::bigint, -1) < 0 OR
      COALESCE((line->>'eligible_line_cents')::bigint, -1) < 0 OR
      (line->>'eligible_line_cents')::bigint IS DISTINCT FROM (line->>'base_line_cents')::bigint - (line->>'product_discount_cents')::bigint OR
      line->>'inventory_policy' IS DISTINCT FROM CASE
        WHEN line->>'product_kind'='power_up' THEN 'digital'
        WHEN line->>'product_kind'='physical' AND (line->>'preorder')::boolean THEN 'preorder'
        WHEN line->>'product_kind'='physical' AND NOT (line->>'preorder')::boolean THEN 'stock'
        ELSE NULL END) OR
     EXISTS (SELECT 1 FROM jsonb_array_elements((_quote->'product_discounts') || (_quote->'order_discounts') || (_quote->'shipping_discounts')) d
      WHERE COALESCE((d->>'amount_cents')::bigint, -1) < 0) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_INVALID';
  END IF;

  -- Snapshot prices/quantities must describe the actual persisted items exactly.
  IF EXISTS (
    WITH expected AS (
      SELECT (line->>'variant_id')::uuid AS variant_id,
             (line->>'quantity')::int AS quantity,
             (line->>'unit_price_cents')::int AS unit_price_cents
      FROM jsonb_array_elements(_quote->'lines') AS line
    ), actual AS (
      SELECT variant_id, SUM(quantity)::int AS quantity, unit_price_cents
      FROM public.order_items WHERE order_id = _order_id
      GROUP BY variant_id, unit_price_cents
    )
    SELECT 1 FROM expected FULL JOIN actual USING (variant_id, quantity, unit_price_cents)
    WHERE expected.variant_id IS NULL OR actual.variant_id IS NULL
  ) THEN RAISE EXCEPTION 'COMMERCE_QUOTE_ITEMS_CHANGED'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
    JOIN public.product_variants v ON v.id=(line->>'variant_id')::uuid
    WHERE v.product_id IS DISTINCT FROM (line->>'product_id')::uuid) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_PRODUCT_MISMATCH';
  END IF;

  _subtotal := (_quote->>'base_subtotal_cents')::bigint;
  _eligible := (_quote->>'eligible_order_subtotal_cents')::bigint;
  _shipping := (_quote->>'shipping_cents')::bigint;
  _shipping_discount := (_quote->>'shipping_discount_cents')::bigint;
  _tax := (_quote->>'tax_cents')::bigint;
  _total := (_quote->>'grand_total_cents')::bigint;
  SELECT COALESCE(SUM((d->>'amount_cents')::bigint), 0) INTO _product_discount FROM jsonb_array_elements(_quote->'product_discounts') d;
  SELECT COALESCE(SUM((d->>'amount_cents')::bigint), 0) INTO _order_discount FROM jsonb_array_elements(_quote->'order_discounts') d;
  IF _subtotal IS NULL OR _eligible IS NULL OR _shipping IS NULL OR _shipping_discount IS NULL OR _tax IS NULL OR _total IS NULL OR
     LEAST(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total, _product_discount, _order_discount) < 0 OR
     GREATEST(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total) > 2147483647 OR
     _eligible <> _subtotal - _product_discount OR _shipping_discount > _shipping OR
     _product_discount <> (SELECT SUM((line->>'product_discount_cents')::bigint) FROM jsonb_array_elements(_quote->'lines') line) OR
     _order_discount > _eligible OR _total <> _eligible - _order_discount + _shipping - _shipping_discount + _tax OR
     (_quote->>'payable_shipping_cents')::bigint IS DISTINCT FROM _shipping - _shipping_discount OR
     (_quote->>'merchandise_total_cents')::bigint IS DISTINCT FROM _eligible - _order_discount OR
     _shipping_discount <> (SELECT COALESCE(SUM((d->>'amount_cents')::bigint), 0) FROM jsonb_array_elements(_quote->'shipping_discounts') d) OR
     _subtotal <> (SELECT COALESCE(SUM(quantity::bigint * unit_price_cents), 0) FROM public.order_items WHERE order_id = _order_id) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_MONEY_MISMATCH';
  END IF;

  _promo_id := (_quote->'promotion'->>'discount_code_id')::uuid;
  IF _promo_id IS NOT NULL THEN
    UPDATE public.discount_codes SET used_count = COALESCE(used_count, 0) + 1
      WHERE id = _promo_id AND status = 'published'
      AND upper(code) = upper(_quote->'promotion'->>'code')
      AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())
      AND (min_subtotal_cents IS NULL OR min_subtotal_cents <= _subtotal)
      AND (max_uses IS NULL OR COALESCE(used_count, 0) < max_uses);
    IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCE_PROMO_NO_LONGER_ELIGIBLE'; END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source' = 'welcome') THEN
    IF _order.user_id IS NULL THEN RAISE EXCEPTION 'COMMERCE_WELCOME_AUTH_REQUIRED'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(_order.user_id::text, 110006));
    IF EXISTS (SELECT 1 FROM public.orders WHERE user_id = _order.user_id AND id <> _order_id
      AND status IN ('paid', 'packed', 'shipped', 'delivered', 'refund_requested', 'refunded')) THEN
      RAISE EXCEPTION 'COMMERCE_WELCOME_ALREADY_USED';
    END IF;
    INSERT INTO public.commerce_welcome_claims(user_id, order_id) VALUES (_order.user_id, _order_id);
  END IF;

  -- Reserve from this quote, not a second read of mutable product flags. The
  -- order lock and transaction also cover promotion/welcome claims above.
  PERFORM public.reserve_commerce_quote_stock(_order_id, _quote);
  UPDATE public.orders SET commerce_quote = _quote, subtotal_cents = _subtotal::int,
    shipping_cents = (_shipping - _shipping_discount)::int, total_cents = _total::int,
    member_tier_snapshot = _quote->'membership_snapshot'->>'tier',
    member_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='member'), 0),
    signup_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome'), 0),
    volume_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'product_discounts') d WHERE d->>'source'='volume'), 0),
    bundle_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'product_discounts') d WHERE d->>'source'='bundle'), 0),
    discount_code_id = _promo_id, reward_code = _quote->'promotion'->>'code',
    updated_at = now()
  WHERE id = _order_id;
  RETURN _quote;
END $$;
REVOKE ALL ON FUNCTION public.finalize_commerce_quote(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_commerce_quote(uuid, jsonb) TO service_role;

-- The legacy standalone counters have no order/owner binding. They are internal
-- now: allowing arbitrary authenticated calls can free another order's usage.
REVOKE ALL ON FUNCTION public.redeem_discount_code(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_discount_code(uuid) FROM PUBLIC, anon, authenticated;

COMMIT;
