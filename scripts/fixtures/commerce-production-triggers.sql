-- Read-only production function definitions captured 2026-09-07.
-- Synthetic supporting tables only; no customer data or external side effects.

CREATE OR REPLACE FUNCTION public.orders_discount_change_recompute()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _fixed_subtotal int := GREATEST(
    0,
    COALESCE(NEW.subtotal_cents, 0)
      - GREATEST(0, COALESCE(NEW.bundle_discount_cents, 0))
      - GREATEST(0, COALESCE(NEW.signup_discount_cents, 0))
      - GREATEST(0, COALESCE(NEW.volume_discount_cents, 0))
  );
  _reward_amount int := GREATEST(0, COALESCE(NEW.reward_amount_cents, 0));
  _reward_free_ship boolean := COALESCE(NEW.reward_free_shipping, false);
  _member_pct int := CASE
    WHEN NEW.member_tier_snapshot = 'elite' AND NEW.member_discount_pct = 10 THEN 10
    WHEN NEW.member_tier_snapshot = 'pro' AND NEW.member_discount_pct = 5 THEN 5
    ELSE 0
  END;
  _reward_pct int := GREATEST(0, COALESCE(NEW.reward_percent, 0));
  _effective_pct int;
  _product_total int;
  _shipping int := COALESCE(NEW.shipping_cents, 0);
  _country text := NEW.shipping_country;
  _rate record;
BEGIN
  IF NEW.status IN ('pending','pending_review') AND (
       COALESCE(NEW.bundle_discount_cents,0) IS DISTINCT FROM COALESCE(OLD.bundle_discount_cents,0)
    OR COALESCE(NEW.signup_discount_cents,0) IS DISTINCT FROM COALESCE(OLD.signup_discount_cents,0)
    OR COALESCE(NEW.volume_discount_cents,0) IS DISTINCT FROM COALESCE(OLD.volume_discount_cents,0)
    OR COALESCE(NEW.reward_percent,0) IS DISTINCT FROM COALESCE(OLD.reward_percent,0)
    OR COALESCE(NEW.reward_amount_cents,0) IS DISTINCT FROM COALESCE(OLD.reward_amount_cents,0)
    OR COALESCE(NEW.reward_free_shipping,false) IS DISTINCT FROM COALESCE(OLD.reward_free_shipping,false)
    OR COALESCE(NEW.member_tier_snapshot,'') IS DISTINCT FROM COALESCE(OLD.member_tier_snapshot,'')
    OR COALESCE(NEW.member_discount_pct,0) IS DISTINCT FROM COALESCE(OLD.member_discount_pct,0)
  ) THEN
    -- Promo (amount / free shipping) suppresses the member percentage.
    IF _reward_amount > 0 OR _reward_free_ship THEN
      _member_pct := 0;
    END IF;
    _effective_pct := GREATEST(_member_pct, _reward_pct);
    _product_total := GREATEST(0, _fixed_subtotal - ROUND((_fixed_subtotal * _effective_pct) / 100.0)::int);
    _reward_amount := LEAST(_reward_amount, _product_total);
    _product_total := _product_total - _reward_amount;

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
    IF _reward_free_ship THEN
      NEW.reward_shipping_discount_cents := _shipping;
      _shipping := 0;
    ELSE
      NEW.reward_shipping_discount_cents := 0;
    END IF;
    NEW.shipping_cents := _shipping;
    NEW.member_discount_cents := CASE
      WHEN _member_pct > _reward_pct THEN ROUND((_fixed_subtotal * _member_pct) / 100.0)::int
      ELSE 0
    END;
    NEW.total_cents := _product_total + _shipping;
  END IF;
  RETURN NEW;
END $function$;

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
  _reward_amount int := 0;
  _reward_free_ship boolean := false;
  _reward_shipping_discount int := 0;
  _product_total int := 0;
BEGIN
  SELECT status, shipping_country, bundle_discount_cents, signup_discount_cents,
         volume_discount_cents, reward_percent, member_tier_snapshot,
         member_discount_pct, reward_amount_cents, reward_free_shipping
    INTO _status, _country, _bundle, _signup, _volume, _reward_pct,
         _tier, _member_pct, _reward_amount, _reward_free_ship
    FROM public.orders WHERE id = _order_id;
  IF _status NOT IN ('pending'::order_status, 'pending_review'::order_status) THEN RETURN NULL; END IF;

  -- Only the exact server-issued perk contexts can produce a member rate.
  _member_pct := CASE
           WHEN _tier = 'elite' AND _member_pct = 10 THEN 10
           WHEN _tier = 'pro' AND _member_pct = 5 THEN 5
           ELSE 0
         END;
  _reward_pct := GREATEST(0, COALESCE(_reward_pct, 0));
  _reward_amount := GREATEST(0, COALESCE(_reward_amount, 0));
  _reward_free_ship := COALESCE(_reward_free_ship, false);
  -- A fixed-amount / free-shipping promo code is mutually exclusive with the
  -- member perk: suppress the member percentage so exactly one benefit applies.
  IF _reward_amount > 0 OR _reward_free_ship THEN
    _member_pct := 0;
  END IF;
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

  -- Product portion after the percentage, then after the fixed-amount code
  -- (never below zero).
  _product_total := GREATEST(0, _fixed_subtotal - _discount);
  _reward_amount := LEAST(_reward_amount, _product_total);
  _product_total := _product_total - _reward_amount;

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
  IF _reward_free_ship THEN
    _reward_shipping_discount := _shipping;
    _shipping := 0;
  END IF;

  UPDATE public.orders SET
    subtotal_cents = _subtotal,
    shipping_cents = _shipping,
    total_cents = _product_total + _shipping,
    member_discount_cents = _member_discount,
    member_shipping_discount_cents = _member_shipping_discount,
    reward_shipping_discount_cents = _reward_shipping_discount,
    updated_at = now()
  WHERE id = _order_id;

  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.release_expired_reservations()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.orders
     set status = 'abandoned'
   where status = 'pending'
     and reservation_expires_at is not null
     and reservation_expires_at < now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.tg_orders_snapshot_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_season_id UUID;
  v_league_id UUID;
  v_org UUID;
  v_rate INT;
  v_amount INT;
  v_parts TEXT[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.notes IS NOT NULL AND NEW.notes LIKE 'flex_entry:%' THEN
      v_parts := string_to_array(NEW.notes, ':');
      IF array_length(v_parts, 1) >= 2 THEN
        BEGIN
          v_season_id := v_parts[2]::UUID;
        EXCEPTION WHEN OTHERS THEN v_season_id := NULL;
        END;
        IF v_season_id IS NOT NULL THEN
          SELECT ls.league_id INTO v_league_id
          FROM public.league_seasons ls WHERE ls.id = v_season_id;
          IF v_league_id IS NOT NULL THEN
            SELECT l.organizer_user_id, COALESCE(l.commission_rate_bps, 0)
              INTO v_org, v_rate
            FROM public.leagues l WHERE l.id = v_league_id;
            IF v_org IS NOT NULL THEN
              v_amount := COALESCE(NEW.total_cents, 0);
              NEW.organizer_user_id := v_org;
              NEW.commission_rate_bps_snapshot := v_rate;
              NEW.commission_cents := FLOOR(v_amount * v_rate / 10000.0)::INT;
              NEW.net_to_organizer_cents := v_amount - NEW.commission_cents;
            END IF;
          END IF;
        END IF;
      END IF;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Lock snapshot columns once populated; allow first-time population for legacy/backfilled rows.
    IF OLD.organizer_user_id IS NOT NULL THEN
      NEW.organizer_user_id := OLD.organizer_user_id;
      NEW.commission_rate_bps_snapshot := OLD.commission_rate_bps_snapshot;
      NEW.commission_cents := OLD.commission_cents;
      NEW.net_to_organizer_cents := OLD.net_to_organizer_cents;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END $function$;

CREATE TRIGGER trg_order_items_totals AFTER INSERT OR UPDATE OR DELETE ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.orders_recompute_totals();
CREATE TRIGGER trg_orders_snapshot_commission BEFORE INSERT OR UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.tg_orders_snapshot_commission();
REVOKE ALL ON FUNCTION public.release_expired_reservations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_reservations() TO service_role;

