-- R170: Multi-currency checkout trigger guard + analytics FX snapshot projection
-- Forward-only, additive, lock_timeout = 8s, non-destructive.

SET lock_timeout = '8s';

-- 1) Guard orders_recompute_totals() so multi-currency orders carrying
--    fx_rate_snapshot IS NOT NULL or currency <> 'MYR' are NEVER overwritten
--    by MYR shipping_rates rows.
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
  _fx_rate numeric;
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
  -- R170: Never reprice a non-MYR or FX-snapshotted order against MYR shipping_rates.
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

-- 2) Project base_currency & fx_rate_snapshot in store_merchandise_sales_snapshot_v1
--    while strictly preserving service_role-only EXECUTE privileges.
CREATE OR REPLACE FUNCTION public.store_merchandise_sales_snapshot_v1(
  p_from timestamptz,
  p_to timestamptz
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
SET row_security = off
AS $$
  WITH params AS (
    SELECT p_from IS NOT NULL AND p_to IS NOT NULL AND p_from < p_to AS valid
  ),
  candidates AS MATERIALIZED (
    SELECT
      o.id, o.created_at, o.status::text AS status,
      o.total_cents, o.subtotal_cents, o.shipping_cents,
      o.currency, o.base_currency, o.fx_rate_snapshot, o.payment_mode
    FROM public.orders AS o
    WHERE o.created_at >= p_from
      AND o.created_at < p_to
      AND (SELECT valid FROM params)
    ORDER BY o.created_at, o.id
    LIMIT 5001
  ),
  parent_count AS (
    SELECT COUNT(*)::integer AS total FROM candidates
  ),
  child_counts AS MATERIALIZED (
    SELECT
      o.id,
      (SELECT COUNT(*)::integer FROM (
        SELECT 1 FROM public.order_items i WHERE i.order_id = o.id LIMIT 101
      ) bounded) AS item_n,
      (SELECT COUNT(*)::integer FROM (
        SELECT 1 FROM public.order_entitlements e WHERE e.order_id = o.id LIMIT 101
      ) bounded) AS entitlement_n,
      (SELECT COUNT(*)::integer FROM (
        SELECT 1 FROM public.payments p WHERE p.order_id = o.id LIMIT 101
      ) bounded) AS payment_n,
      (SELECT COUNT(*)::integer FROM (
        SELECT 1 FROM public.refund_requests r WHERE r.order_id = o.id LIMIT 101
      ) bounded) AS refund_n
    FROM candidates o
    WHERE (SELECT total FROM parent_count) <= 5000
  ),
  coverage AS (
    SELECT
      COALESCE(BOOL_AND(
        item_n <= 100 AND entitlement_n <= 100
        AND payment_n <= 100 AND refund_n <= 100
      ), true) AS per_order_ok,
      COALESCE(SUM(item_n + entitlement_n + payment_n + refund_n), 0) <= 10000 AS payload_ok
    FROM child_counts
  ),
  cross_refund_order_conflicts AS MATERIALIZED (
    SELECT DISTINCT capture.order_id
    FROM public.refund_requests AS mismatch
    JOIN public.payments AS capture ON capture.id = mismatch.payment_id
    JOIN candidates AS window_order ON window_order.id = capture.order_id
    WHERE mismatch.order_id IS DISTINCT FROM capture.order_id
  ),
  snap AS MATERIALIZED (
    SELECT
      o.id, o.created_at, o.status, o.total_cents, o.subtotal_cents,
      o.shipping_cents, o.currency, o.base_currency, o.fx_rate_snapshot, o.payment_mode,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'variant_id', i.variant_id,
            'product_id', pv.product_id,
            'product_title', i.product_title,
            'quantity', i.quantity, 'unit_price_cents', i.unit_price_cents
          ) ORDER BY i.id
        )
        FROM (
          SELECT id, variant_id, product_title, quantity, unit_price_cents
          FROM public.order_items
          WHERE order_id = o.id
          ORDER BY id LIMIT 100
        ) AS i
        LEFT JOIN public.product_variants pv ON pv.id = i.variant_id
      ), '[]'::jsonb) AS order_items,
      c.item_n AS order_item_count,
      c.entitlement_n AS entitlement_count,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', p.id, 'order_id', p.order_id,
            'status', p.status::text, 'amount_cents', p.amount_cents,
            'currency', p.currency, 'provider', p.provider::text,
            'provider_ref', p.provider_ref, 'created_at', p.created_at,
            'provider_ref_global_count', CASE WHEN p.provider_ref IS NULL THEN 0 ELSE (
              SELECT COUNT(*)::integer FROM (
                SELECT 1 FROM public.payments global_p
                WHERE global_p.provider = p.provider
                  AND btrim(global_p.provider_ref, E' \t\n\r') = btrim(p.provider_ref, E' \t\n\r')
                LIMIT 2
              ) provider_refs
            ) END
          ) ORDER BY p.id
        )
        FROM (
          SELECT id, order_id, status, amount_cents, currency,
                 provider, provider_ref, created_at
          FROM public.payments
          WHERE order_id = o.id
          ORDER BY id LIMIT 100
        ) AS p
      ), '[]'::jsonb) AS payment_rows,
      c.payment_n AS payment_count,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', r.id, 'order_id', r.order_id,
            'status', r.status, 'amount_cents', r.amount_cents,
            'provider_ref', r.provider_ref,
            'payment_id', r.payment_id, 'rail_id', r.rail_id,
            'provider_ref_global_count', CASE WHEN r.provider_ref IS NULL THEN 0 ELSE (
              SELECT COUNT(*)::integer FROM (
                SELECT 1 FROM public.refund_requests global_r
                WHERE btrim(global_r.rail_id, E' \t\n\r') = btrim(r.rail_id, E' \t\n\r')
                  AND btrim(global_r.provider_ref, E' \t\n\r') = btrim(r.provider_ref, E' \t\n\r')
                LIMIT 2
              ) refund_refs
            ) END
          ) ORDER BY r.id
        )
        FROM (
          SELECT id, order_id, status, amount_cents, provider_ref,
                 payment_id, rail_id
          FROM public.refund_requests
          WHERE order_id = o.id
          ORDER BY id LIMIT 100
        ) AS r
      ), '[]'::jsonb) AS refund_rows,
      c.refund_n AS refund_count,
      EXISTS (
        SELECT 1 FROM cross_refund_order_conflicts AS anomaly
        WHERE anomaly.order_id = o.id
      ) AS refund_cross_order_conflict
    FROM candidates o
    JOIN child_counts c ON c.id = o.id
    WHERE (SELECT valid FROM params)
      AND (SELECT total FROM parent_count) <= 5000
      AND (SELECT per_order_ok FROM coverage)
      AND (SELECT payload_ok FROM coverage)
  )
  SELECT jsonb_build_object(
    'version', 1,
    'statement_at', statement_timestamp(),
    'complete',
      (SELECT valid FROM params)
      AND (SELECT total FROM parent_count) <= 5000
      AND (SELECT per_order_ok FROM coverage)
      AND (SELECT payload_ok FROM coverage),
    'rows',
      COALESCE(
        (SELECT jsonb_agg(to_jsonb(w) ORDER BY w.created_at, w.id) FROM snap w),
        '[]'::jsonb
      )
  )
$$;

REVOKE ALL ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
  TO service_role;

RESET lock_timeout;
