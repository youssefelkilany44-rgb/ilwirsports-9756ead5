
CREATE TABLE IF NOT EXISTS public.store_best_sellers (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  sales_qty integer NOT NULL DEFAULT 0,
  rank integer NOT NULL DEFAULT 0,
  window_days integer NOT NULL DEFAULT 30,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.store_best_sellers TO anon, authenticated;
GRANT ALL ON public.store_best_sellers TO service_role;

ALTER TABLE public.store_best_sellers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "best_sellers read all"
  ON public.store_best_sellers FOR SELECT USING (true);

CREATE POLICY "best_sellers admin write"
  ON public.store_best_sellers FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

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
BEGIN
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
  ) s;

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

DO $$
BEGIN
  PERFORM cron.unschedule('refresh-store-best-sellers');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'refresh-store-best-sellers',
  '7 * * * *',
  $$ SELECT public.refresh_store_best_sellers(30, 10, 3); $$
);

SELECT public.refresh_store_best_sellers(30, 10, 3);
