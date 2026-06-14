-- 1) Additive: early_access_until on products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS early_access_until timestamptz;

CREATE INDEX IF NOT EXISTS products_early_access_idx
  ON public.products (early_access_until)
  WHERE early_access_until IS NOT NULL;

-- 2) Helper: resolve a user's effective membership tier
CREATE OR REPLACE FUNCTION public.user_membership_tier(_uid uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT tier::text
    FROM public.memberships
    WHERE user_id = _uid
      AND status = 'active'
      AND (period_end IS NULL OR period_end > now())
    ORDER BY CASE tier::text
      WHEN 'elite' THEN 3
      WHEN 'pro'   THEN 2
      WHEN 'plus'  THEN 1
      ELSE 0
    END DESC
    LIMIT 1
  ), 'free');
$$;

GRANT EXECUTE ON FUNCTION public.user_membership_tier(uuid) TO authenticated, service_role;

-- 3) Recompute totals trigger: stack member discount + free shipping
CREATE OR REPLACE FUNCTION public.orders_recompute_totals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _order_id uuid := COALESCE(NEW.order_id, OLD.order_id);
  _status order_status;
  _subtotal int := 0;
  _shipping int := 0;
  _discount int := 0;
  _member_discount int := 0;
  _member_pct int := 0;
  _pct int;
  _country text;
  _uid uuid;
  _tier text;
  _rate record;
BEGIN
  SELECT status, shipping_country, reward_percent, user_id
    INTO _status, _country, _pct, _uid
    FROM public.orders WHERE id = _order_id;
  IF _status NOT IN ('pending'::order_status, 'pending_review'::order_status) THEN RETURN NULL; END IF;

  SELECT COALESCE(SUM(unit_price_cents * quantity), 0) INTO _subtotal
    FROM public.order_items WHERE order_id = _order_id;

  _tier := public.user_membership_tier(_uid);
  _member_pct := CASE _tier
    WHEN 'elite' THEN 10
    WHEN 'pro'   THEN 5
    ELSE 0
  END;
  IF _member_pct > 0 THEN
    _member_discount := ROUND(_subtotal * _member_pct / 100.0);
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

  -- Elite: free shipping
  IF _tier = 'elite' THEN
    _shipping := 0;
  END IF;

  IF _pct IS NOT NULL AND _pct > 0 THEN
    _discount := ROUND(_subtotal * _pct / 100.0);
  END IF;

  UPDATE public.orders SET
    subtotal_cents = _subtotal,
    shipping_cents = _shipping,
    total_cents = GREATEST(0, _subtotal - _discount - _member_discount) + _shipping,
    updated_at = now()
  WHERE id = _order_id;

  RETURN NULL;
END $function$;