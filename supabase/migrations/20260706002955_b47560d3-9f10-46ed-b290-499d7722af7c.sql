
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS volume_discount_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gwp_offer_id uuid REFERENCES public.store_gwp_offers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS barakah_contribution_cents integer NOT NULL DEFAULT 0;

-- Update totals trigger to subtract known discounts alongside subtotal
CREATE OR REPLACE FUNCTION public.orders_recompute_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _order_id uuid := COALESCE(NEW.order_id, OLD.order_id);
  _status order_status;
  _subtotal int := 0;
  _shipping int := 0;
  _country text;
  _rate record;
  _bundle int := 0;
  _signup int := 0;
  _volume int := 0;
  _reward int := 0;
  _reward_pct int;
BEGIN
  SELECT status, shipping_country, bundle_discount_cents, signup_discount_cents,
         volume_discount_cents, reward_percent
    INTO _status, _country, _bundle, _signup, _volume, _reward_pct
    FROM public.orders WHERE id = _order_id;
  IF _status NOT IN ('pending'::order_status, 'pending_review'::order_status) THEN RETURN NULL; END IF;

  SELECT COALESCE(SUM(unit_price_cents * quantity), 0) INTO _subtotal
    FROM public.order_items WHERE order_id = _order_id;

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

  _bundle := COALESCE(_bundle, 0);
  _signup := COALESCE(_signup, 0);
  _volume := COALESCE(_volume, 0);
  IF _reward_pct IS NOT NULL AND _reward_pct > 0 THEN
    _reward := (GREATEST(0, _subtotal - _bundle - _signup - _volume) * _reward_pct) / 100;
  END IF;

  UPDATE public.orders SET
    subtotal_cents = _subtotal,
    shipping_cents = _shipping,
    total_cents = GREATEST(0, _subtotal - _bundle - _signup - _volume - _reward) + _shipping,
    updated_at = now()
  WHERE id = _order_id;

  RETURN NULL;
END $$;

-- Re-fire the trigger when discount columns change so total_cents stays in sync
DROP TRIGGER IF EXISTS trg_orders_discount_recompute ON public.orders;
CREATE OR REPLACE FUNCTION public.orders_discount_change_recompute()
RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Only recompute when discount inputs change to avoid recursion.
  IF NEW.status IN ('pending','pending_review') AND (
       COALESCE(NEW.bundle_discount_cents,0) IS DISTINCT FROM COALESCE(OLD.bundle_discount_cents,0)
    OR COALESCE(NEW.signup_discount_cents,0) IS DISTINCT FROM COALESCE(OLD.signup_discount_cents,0)
    OR COALESCE(NEW.volume_discount_cents,0) IS DISTINCT FROM COALESCE(OLD.volume_discount_cents,0)
    OR COALESCE(NEW.reward_percent,0) IS DISTINCT FROM COALESCE(OLD.reward_percent,0)
  ) THEN
    NEW.total_cents := GREATEST(
      0,
      COALESCE(NEW.subtotal_cents,0)
        - COALESCE(NEW.bundle_discount_cents,0)
        - COALESCE(NEW.signup_discount_cents,0)
        - COALESCE(NEW.volume_discount_cents,0)
        - ((GREATEST(0,
              COALESCE(NEW.subtotal_cents,0)
              - COALESCE(NEW.bundle_discount_cents,0)
              - COALESCE(NEW.signup_discount_cents,0)
              - COALESCE(NEW.volume_discount_cents,0)
           ) * COALESCE(NEW.reward_percent,0)) / 100)
    ) + COALESCE(NEW.shipping_cents,0);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_orders_discount_recompute
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_discount_change_recompute();
