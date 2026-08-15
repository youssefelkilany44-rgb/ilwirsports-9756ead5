-- STORE-B5: immutable checkout context for the built membership store perks.
--
-- Stacking rule: the member percentage and reward percentage are mutually
-- exclusive. The trigger applies GREATEST(member_discount_pct, reward_percent)
-- once to the product subtotal after the fixed bundle, signup, and volume
-- discounts. It never adds the percentages and never discounts shipping.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS member_tier_snapshot text,
  ADD COLUMN IF NOT EXISTS member_discount_pct integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS member_discount_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS member_shipping_discount_cents integer NOT NULL DEFAULT 0;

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
  _reward_pct int := 0;
  _member_pct int := 0;
  _tier text;
  _effective_pct int := 0;
  _fixed_subtotal int := 0;
  _discount int := 0;
  _member_discount int := 0;
  _member_shipping_discount int := 0;
BEGIN
  SELECT status, shipping_country, bundle_discount_cents, signup_discount_cents,
         volume_discount_cents, reward_percent, member_tier_snapshot,
         member_discount_pct
    INTO _status, _country, _bundle, _signup, _volume, _reward_pct,
         _tier, _member_pct
    FROM public.orders WHERE id = _order_id;
  IF _status NOT IN ('pending'::order_status, 'pending_review'::order_status) THEN RETURN NULL; END IF;

  -- Only the exact server-issued perk contexts can produce a member rate.
  -- Unknown, malformed, or guest contexts fail closed to zero.
  _member_pct := CASE
           WHEN _tier = 'elite' AND _member_pct = 10 THEN 10
           WHEN _tier = 'pro' AND _member_pct = 5 THEN 5
           ELSE 0
         END;
  _reward_pct := GREATEST(0, COALESCE(_reward_pct, 0));
  _bundle := GREATEST(0, COALESCE(_bundle, 0));
  _signup := GREATEST(0, COALESCE(_signup, 0));
  _volume := GREATEST(0, COALESCE(_volume, 0));

  SELECT COALESCE(SUM(unit_price_cents * quantity), 0) INTO _subtotal
    FROM public.order_items WHERE order_id = _order_id;
  _fixed_subtotal := GREATEST(0, _subtotal - _bundle - _signup - _volume);
  _effective_pct := GREATEST(_member_pct, _reward_pct);
  _discount := ROUND((_fixed_subtotal * _effective_pct) / 100.0)::int;
  _member_discount := 0;
  IF _member_pct > _reward_pct THEN
    _member_discount := ROUND((_fixed_subtotal * _member_pct) / 100.0)::int;
  END IF;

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
  IF _member_pct = 10 THEN
    _member_shipping_discount := _shipping;
    _shipping := 0;
  END IF;

  UPDATE public.orders SET
    subtotal_cents = _subtotal,
    shipping_cents = _shipping,
    total_cents = GREATEST(0, _fixed_subtotal - _discount) + _shipping,
    member_discount_cents = _member_discount,
    member_shipping_discount_cents = _member_shipping_discount,
    updated_at = now()
  WHERE id = _order_id;

  RETURN NULL;
END $$;

-- Keep direct draft updates aligned with the same server-computed stacking rule.
DROP TRIGGER IF EXISTS trg_orders_discount_recompute ON public.orders;
CREATE OR REPLACE FUNCTION public.orders_discount_change_recompute()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _fixed_subtotal int := GREATEST(
    0,
    COALESCE(NEW.subtotal_cents, 0)
      - GREATEST(0, COALESCE(NEW.bundle_discount_cents, 0))
      - GREATEST(0, COALESCE(NEW.signup_discount_cents, 0))
      - GREATEST(0, COALESCE(NEW.volume_discount_cents, 0))
  );
  _member_pct int := CASE
    WHEN NEW.member_tier_snapshot = 'elite' AND NEW.member_discount_pct = 10 THEN 10
    WHEN NEW.member_tier_snapshot = 'pro' AND NEW.member_discount_pct = 5 THEN 5
    ELSE 0
  END;
  _reward_pct int := GREATEST(0, COALESCE(NEW.reward_percent, 0));
  _effective_pct int;
  _shipping int := COALESCE(NEW.shipping_cents, 0);
  _country text := NEW.shipping_country;
  _rate record;
BEGIN
  IF NEW.status IN ('pending','pending_review') AND (
       COALESCE(NEW.bundle_discount_cents,0) IS DISTINCT FROM COALESCE(OLD.bundle_discount_cents,0)
    OR COALESCE(NEW.signup_discount_cents,0) IS DISTINCT FROM COALESCE(OLD.signup_discount_cents,0)
    OR COALESCE(NEW.volume_discount_cents,0) IS DISTINCT FROM COALESCE(OLD.volume_discount_cents,0)
    OR COALESCE(NEW.reward_percent,0) IS DISTINCT FROM COALESCE(OLD.reward_percent,0)
    OR COALESCE(NEW.member_tier_snapshot,'') IS DISTINCT FROM COALESCE(OLD.member_tier_snapshot,'')
    OR COALESCE(NEW.member_discount_pct,0) IS DISTINCT FROM COALESCE(OLD.member_discount_pct,0)
  ) THEN
    _effective_pct := GREATEST(_member_pct, _reward_pct);
    SELECT * INTO _rate FROM public.shipping_rates
      WHERE region = COALESCE(_country, 'MY') LIMIT 1;
    IF _rate IS NULL THEN
      SELECT * INTO _rate FROM public.shipping_rates WHERE region = 'MY' LIMIT 1;
    END IF;
    IF _rate IS NOT NULL THEN
      IF _rate.free_above_cents IS NOT NULL
         AND COALESCE(NEW.subtotal_cents, 0) >= _rate.free_above_cents THEN
        _shipping := 0;
      ELSE
        _shipping := _rate.rate_cents;
      END IF;
    ELSE
      _shipping := 0;
    END IF;
    IF _member_pct = 10 THEN
      NEW.member_shipping_discount_cents := _shipping;
      _shipping := 0;
    ELSE
      NEW.member_shipping_discount_cents := 0;
    END IF;
    NEW.shipping_cents := _shipping;
    NEW.member_discount_cents := CASE
      WHEN _member_pct > _reward_pct THEN ROUND((_fixed_subtotal * _member_pct) / 100.0)::int
      ELSE 0
    END;
    NEW.total_cents := GREATEST(
      0,
      _fixed_subtotal - ROUND((_fixed_subtotal * _effective_pct) / 100.0)::int
    ) + _shipping;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_orders_discount_recompute
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_discount_change_recompute();
