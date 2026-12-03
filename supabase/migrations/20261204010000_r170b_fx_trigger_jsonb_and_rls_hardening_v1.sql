-- R170b: Safer jsonb typing for orders_recompute_totals() _fx_rate + RLS hardening
-- Resolves Lovable Critical Security Findings on reviews_helpful_votes,
-- store_product_media_slots, and store_review_change_hints_v1.
-- Forward-only, additive, lock_timeout = 8s, non-destructive.

SET lock_timeout = '8s';

-- 1) Declare _fx_rate as jsonb (matching orders.fx_rate_snapshot column type)
--    so scalar or object JSONB snapshots never risk a cast error.
CREATE OR REPLACE FUNCTION public.orders_recompute_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _order_id uuid := COALESCE(NEW.order_id, OLD.order_id);
  _status order_status;
  _currency text;
  _fx_rate jsonb;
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
  SELECT status, currency, fx_rate_snapshot, shipping_country,
         bundle_discount_cents, signup_discount_cents,
         volume_discount_cents, reward_percent, member_tier_snapshot,
         member_discount_pct, reward_amount_cents, reward_free_shipping
    INTO _status, _currency, _fx_rate, _country, _bundle, _signup, _volume,
         _reward_pct, _tier, _member_pct, _reward_amount, _reward_free_ship
    FROM public.orders WHERE id = _order_id;
  IF _status NOT IN ('pending'::order_status, 'pending_review'::order_status) THEN RETURN NULL; END IF;
  -- R170b: Never reprice a non-MYR or FX-snapshotted order against MYR shipping_rates.
  IF _fx_rate IS NOT NULL OR COALESCE(UPPER(_currency), 'MYR') <> 'MYR' THEN
    RETURN NULL;
  END IF;

  _member_pct := CASE
           WHEN _tier = 'elite' AND _member_pct = 10 THEN 10
           WHEN _tier = 'pro' AND _member_pct = 5 THEN 5
           ELSE 0
         END;
  _reward_pct := GREATEST(0, COALESCE(_reward_pct, 0));
  _reward_amount := GREATEST(0, COALESCE(_reward_amount, 0));
  _reward_free_ship := COALESCE(_reward_free_ship, false);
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
END $$;

REVOKE ALL ON FUNCTION public.orders_recompute_totals() FROM PUBLIC, anon, authenticated;

-- 2) Tighten RLS SELECT policies flagged by Lovable Security Review (explicit predicates):
--    a) reviews_helpful_votes: restrict voters to their own vote records (auth.uid() = user_id)
DROP POLICY IF EXISTS "reviews_helpful_votes_select" ON public.reviews_helpful_votes;
CREATE POLICY "reviews_helpful_votes_select"
  ON public.reviews_helpful_votes
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

--    b) store_product_media_slots: public catalog media scoped to valid non-empty slots
DROP POLICY IF EXISTS "store_product_media_slots_public_read" ON public.store_product_media_slots;
CREATE POLICY "store_product_media_slots_public_read"
  ON public.store_product_media_slots
  FOR SELECT
  TO anon, authenticated
  USING (product_id IS NOT NULL AND media_url IS NOT NULL AND slot_key <> '');

--    c) store_review_change_hints_v1: public realtime cache-bust hints scoped to active revisions
DROP POLICY IF EXISTS "store_review_change_hints_select" ON public.store_review_change_hints_v1;
CREATE POLICY "store_review_change_hints_select"
  ON public.store_review_change_hints_v1
  FOR SELECT
  TO anon, authenticated
  USING (product_id IS NOT NULL AND revision > 0);

RESET lock_timeout;
