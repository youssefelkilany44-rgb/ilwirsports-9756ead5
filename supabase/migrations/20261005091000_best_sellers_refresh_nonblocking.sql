-- Phase C hotfix 2026-10-05 — same lock pile-up hazard as refresh_leaderboards.
-- refresh_store_best_sellers() (hourly cron) used TRUNCATE on
-- public.store_best_sellers, which the public storefront reads on every Store
-- / PDP render. TRUNCATE = ACCESS EXCLUSIVE: if any long reader is present it
-- queues, and every storefront read queues behind it.
-- Fix: DELETE (ROW EXCLUSIVE, readers unaffected), skip if a run is already in
-- progress, fail fast on lock contention. Body otherwise identical to live.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.refresh_store_best_sellers(_window_days integer DEFAULT 30, _top_percent numeric DEFAULT 10, _min_products integer DEFAULT 3)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET lock_timeout TO '2s'
 SET statement_timeout TO '30s'
AS $function$
DECLARE
  _cutoff integer;
  _total integer;
  _inserted integer;
  _min_units integer := 10;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('refresh_store_best_sellers')) THEN
    RETURN 0;
  END IF;

  IF to_regclass('public.store_settings') IS NOT NULL THEN
    SELECT COALESCE(
      (SELECT min_badge_paid_units FROM public.store_settings LIMIT 1), 10)
      INTO _min_units;
    IF _min_units IS NULL OR _min_units < 1 THEN
      _min_units := 10;
    END IF;
  END IF;

  CREATE TEMP TABLE _ranked ON COMMIT DROP AS
  SELECT product_id, qty,
         ROW_NUMBER() OVER (ORDER BY qty DESC)::int AS rn
  FROM (
    SELECT pv.product_id, SUM(oi.quantity)::int AS qty
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    JOIN public.product_variants pv ON pv.id = oi.variant_id
    WHERE o.created_at >= now() - make_interval(days => _window_days)
      AND o.status::text IN ('paid','shipped','delivered','packed')
    GROUP BY pv.product_id
  ) s
  WHERE qty >= _min_units;

  SELECT COUNT(*) INTO _total FROM _ranked;
  _cutoff := GREATEST(_min_products, CEIL(COALESCE(_total,0) * (_top_percent / 100.0))::int);

  DELETE FROM public.store_best_sellers;
  INSERT INTO public.store_best_sellers(product_id, sales_qty, rank, window_days, updated_at)
  SELECT product_id, qty, rn, _window_days, now()
  FROM _ranked
  WHERE rn <= _cutoff;

  GET DIAGNOSTICS _inserted = ROW_COUNT;
  RETURN _inserted;
END;
$function$;

COMMIT;
