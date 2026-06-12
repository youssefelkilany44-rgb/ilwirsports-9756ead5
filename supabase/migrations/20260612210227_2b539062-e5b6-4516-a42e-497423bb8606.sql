
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS reward_code text,
  ADD COLUMN IF NOT EXISTS reward_percent int;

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
  _pct int;
  _country text;
  _rate record;
BEGIN
  SELECT status, shipping_country, reward_percent INTO _status, _country, _pct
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

  IF _pct IS NOT NULL AND _pct > 0 THEN
    _discount := ROUND(_subtotal * _pct / 100.0);
  END IF;

  UPDATE public.orders SET
    subtotal_cents = _subtotal,
    shipping_cents = _shipping,
    total_cents = GREATEST(0, _subtotal - _discount) + _shipping,
    updated_at = now()
  WHERE id = _order_id;

  RETURN NULL;
END $function$;
