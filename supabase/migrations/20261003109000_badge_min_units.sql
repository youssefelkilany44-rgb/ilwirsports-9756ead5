-- ============================================================================
-- 015 T081 — best-seller badges require a sales floor (FR-E02).
-- ============================================================================
-- STATUS: AUTHORED, NOT APPLIED. Production application is owner-gated.
--
-- refresh_store_best_sellers (hourly pg_cron) ranked paid units and badged
-- the top slice with no minimum: a product with a single paid unit could wear
-- "Popular this month". After this migration a product needs at least
-- store_settings.min_badge_paid_units paid units in the window (default 10).
-- The setting is read inside the function (defensive to_regclass: a missing
-- table keeps the documented default instead of breaking the refresh).
-- Legacy rows below the floor fall out on the next refresh; nothing is
-- deleted by hand. Re-apply is idempotent (CREATE OR REPLACE + same cron
-- name via unschedule/schedule).
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.refresh_store_best_sellers(
  _window_days integer DEFAULT 30,
  _top_percent numeric DEFAULT 10,
  _min_products integer DEFAULT 3
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _cutoff integer;
  _total integer;
  _inserted integer;
  _min_units integer := 10;
BEGIN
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

  TRUNCATE public.store_best_sellers;
  INSERT INTO public.store_best_sellers(product_id, sales_qty, rank, window_days, updated_at)
  SELECT product_id, qty, rn, _window_days, now()
  FROM _ranked
  WHERE rn <= _cutoff;

  GET DIAGNOSTICS _inserted = ROW_COUNT;
  RETURN _inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_store_best_sellers(integer, numeric, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refresh_store_best_sellers(integer, numeric, integer) TO service_role;

-- Same hourly schedule, re-asserted. Guarded on pg_cron like the other
-- scheduled jobs: environments without the extension keep the function and
-- the immediate refresh below, not a failed migration.
-- Phase C (C10): look the job up first. An unschedule of a missing job
-- raised, and the blanket handler swallowed it, silently skipping the schedule.
DO $guard$
DECLARE _jobid bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'refresh-store-best-sellers';
    IF _jobid IS NOT NULL THEN
      PERFORM cron.unschedule(_jobid);
    END IF;
    PERFORM cron.schedule(
      'refresh-store-best-sellers',
      '7 * * * *',
      $$ SELECT public.refresh_store_best_sellers(30, 10, 3); $$
    );
  END IF;
END $guard$;

SELECT public.refresh_store_best_sellers(30, 10, 3);

COMMIT;
