
-- STEP 11: Store conversion stack — additive columns + product_bundles table + trigger update.

-- 1) product_bundles: admin-managed "Complete the Kit" definitions.
CREATE TABLE public.product_bundles (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  product_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  discount_pct int NOT NULL DEFAULT 10 CHECK (discount_pct >= 0 AND discount_pct <= 90),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.product_bundles TO anon, authenticated;
GRANT ALL ON public.product_bundles TO service_role;
ALTER TABLE public.product_bundles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read active bundles"
  ON public.product_bundles FOR SELECT
  USING (active = true);

CREATE POLICY "Admins manage bundles"
  ON public.product_bundles FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE OR REPLACE FUNCTION public.tg_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TRIGGER product_bundles_touch
  BEFORE UPDATE ON public.product_bundles
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- 2) Additive columns.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS upsell_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS bundle_discount_cents int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS signup_discount_cents int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS signup_discount_pct   int;

ALTER TABLE public.carts
  ADD COLUMN IF NOT EXISTS last_activity_at         timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS recovery_push_sent_at    timestamptz,
  ADD COLUMN IF NOT EXISTS recovery_email_sent_at   timestamptz,
  ADD COLUMN IF NOT EXISTS recovery_code            text;

-- Cart activity trigger — touch parent cart on any cart_item write.
CREATE OR REPLACE FUNCTION public.tg_touch_cart_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _cid uuid := COALESCE(NEW.cart_id, OLD.cart_id);
BEGIN
  IF _cid IS NOT NULL THEN
    UPDATE public.carts
      SET last_activity_at = now(), updated_at = now()
      WHERE id = _cid;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

DROP TRIGGER IF EXISTS cart_items_touch_cart ON public.cart_items;
CREATE TRIGGER cart_items_touch_cart
  AFTER INSERT OR UPDATE OR DELETE ON public.cart_items
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_cart_activity();

-- 3) Rewrite orders_recompute_totals to subtract bundle + signup discounts
--    (both server-computed, never client-trusted). Preserves existing behavior
--    for reward_code + member tier + elite free shipping.
CREATE OR REPLACE FUNCTION public.orders_recompute_totals()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _order_id uuid := COALESCE(NEW.order_id, OLD.order_id);
  _status order_status;
  _subtotal int := 0;
  _shipping int := 0;
  _discount int := 0;
  _member_discount int := 0;
  _member_pct int := 0;
  _bundle int := 0;
  _signup int := 0;
  _pct int;
  _country text;
  _uid uuid;
  _tier text;
  _rate record;
BEGIN
  SELECT status, shipping_country, reward_percent, user_id,
         COALESCE(bundle_discount_cents,0), COALESCE(signup_discount_cents,0)
    INTO _status, _country, _pct, _uid, _bundle, _signup
    FROM public.orders WHERE id = _order_id;
  IF _status NOT IN ('pending'::order_status, 'pending_review'::order_status) THEN RETURN NULL; END IF;

  SELECT COALESCE(SUM(unit_price_cents * quantity), 0) INTO _subtotal
    FROM public.order_items WHERE order_id = _order_id;

  _tier := public.user_membership_tier(_uid);
  _member_pct := CASE _tier WHEN 'elite' THEN 10 WHEN 'pro' THEN 5 ELSE 0 END;
  IF _member_pct > 0 THEN _member_discount := ROUND(_subtotal * _member_pct / 100.0); END IF;

  SELECT * INTO _rate FROM public.shipping_rates
    WHERE region = COALESCE(_country, 'MY') LIMIT 1;
  IF _rate IS NULL THEN
    SELECT * INTO _rate FROM public.shipping_rates WHERE region = 'MY' LIMIT 1;
  END IF;
  IF _rate IS NOT NULL THEN
    IF _rate.free_above_cents IS NOT NULL AND _subtotal >= _rate.free_above_cents THEN
      _shipping := 0;
    ELSE
      _shipping := _rate.rate_cents;
    END IF;
  END IF;
  IF _tier = 'elite' THEN _shipping := 0; END IF;

  IF _pct IS NOT NULL AND _pct > 0 THEN
    _discount := ROUND(_subtotal * _pct / 100.0);
  END IF;

  UPDATE public.orders SET
    subtotal_cents = _subtotal,
    shipping_cents = _shipping,
    total_cents = GREATEST(0, _subtotal - _discount - _member_discount - _bundle - _signup) + _shipping,
    updated_at = now()
  WHERE id = _order_id;

  RETURN NULL;
END $$;
