-- Popularity badge v2 (idempotent). Apply via the Lovable SQL editor (Lovable does not auto-apply).
-- Fixes: free claims were counted as paid sales (a free PDF wore "Popular this month"),
-- units let one bulk buyer earn it, internal/test accounts counted, and 2 of 3 products could be badged.
-- Rules (30 day window, statuses paid/packed/shipped/delivered):
--   * metric = DISTINCT BUYERS (user id, else guest email), not units
--   * paid products (price > 0, order total > 0): need store_settings.min_badge_paid_units buyers (default 10)
--   * free products (price = 0): ranked separately, need 25 distinct claimants; shown as "Most claimed" in the app
--   * admins and @example.com / @ilwirsports.app accounts are excluded
--   * badges only when the catalog has 4+ published products ([QA] products do not count)
--   * at most min(2, max(1, catalog/3)) badges; paid fills slots first; ties: buyers, latest order, newer product
CREATE OR REPLACE FUNCTION public.refresh_store_best_sellers(_window_days integer DEFAULT 30, _top_percent numeric DEFAULT 10, _min_products integer DEFAULT 3)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET lock_timeout TO '2s'
 SET statement_timeout TO '30s'
AS $function$
DECLARE
  _min_paid integer := 10;
  _min_free integer := 25;
  _catalog integer;
  _slots integer;
  _inserted integer;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('refresh_store_best_sellers')) THEN
    RETURN 0;
  END IF;

  IF to_regclass('public.store_settings') IS NOT NULL THEN
    SELECT COALESCE((SELECT min_badge_paid_units FROM public.store_settings LIMIT 1), 10) INTO _min_paid;
    IF _min_paid IS NULL OR _min_paid < 1 THEN _min_paid := 10; END IF;
  END IF;

  SELECT COUNT(*) INTO _catalog
  FROM public.products p
  WHERE p.status::text = 'published' AND p.title NOT ILIKE '[QA]%';

  DELETE FROM public.store_best_sellers;
  IF _catalog < 4 THEN
    RETURN 0;
  END IF;
  _slots := LEAST(2, GREATEST(1, _catalog / 3));

  CREATE TEMP TABLE _ranked ON COMMIT DROP AS
  WITH sales AS (
    SELECT pv.product_id,
           (p.price_cents = 0) AS is_free,
           COALESCE(o.user_id::text, lower(o.guest_email), o.id::text) AS buyer,
           o.created_at
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    JOIN public.product_variants pv ON pv.id = oi.variant_id
    JOIN public.products p ON p.id = pv.product_id
    LEFT JOIN auth.users u ON u.id = o.user_id
    WHERE o.created_at >= now() - make_interval(days => _window_days)
      AND o.status::text IN ('paid','shipped','delivered','packed')
      AND p.status::text = 'published'
      AND p.title NOT ILIKE '[QA]%'
      AND (p.price_cents = 0 OR (p.price_cents > 0 AND o.total_cents > 0))
      AND NOT (o.user_id IS NOT NULL AND public.has_role(o.user_id, 'admin'::app_role))
      AND lower(COALESCE(u.email, o.guest_email, '')) NOT LIKE '%@example.com'
      AND lower(COALESCE(u.email, o.guest_email, '')) NOT LIKE '%@ilwirsports.app'
  ), agg AS (
    SELECT s.product_id, s.is_free,
           COUNT(DISTINCT s.buyer)::int AS buyers,
           MAX(s.created_at) AS last_order
    FROM sales s
    GROUP BY s.product_id, s.is_free
  )
  SELECT a.product_id, a.buyers, a.is_free,
         ROW_NUMBER() OVER (
           ORDER BY a.is_free ASC, a.buyers DESC, a.last_order DESC, p.created_at DESC
         )::int AS rn
  FROM agg a
  JOIN public.products p ON p.id = a.product_id
  WHERE (NOT a.is_free AND a.buyers >= _min_paid)
     OR (a.is_free AND a.buyers >= _min_free);

  INSERT INTO public.store_best_sellers(product_id, sales_qty, rank, window_days, updated_at)
  SELECT product_id, buyers, rn, _window_days, now()
  FROM _ranked
  WHERE rn <= _slots;

  GET DIAGNOSTICS _inserted = ROW_COUNT;
  RETURN _inserted;
END;
$function$;

REVOKE ALL ON FUNCTION public.refresh_store_best_sellers(integer, numeric, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refresh_store_best_sellers(integer, numeric, integer) TO service_role;

SELECT public.refresh_store_best_sellers(30, 10, 3);
