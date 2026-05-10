
-- Wishlists
CREATE TABLE IF NOT EXISTS public.wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  product_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, product_id)
);
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
CREATE POLICY "wishlist read own" ON public.wishlists FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "wishlist write own" ON public.wishlists FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "wishlist delete own" ON public.wishlists FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Shipping rates
CREATE TABLE IF NOT EXISTS public.shipping_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region text NOT NULL UNIQUE,
  rate_cents integer NOT NULL DEFAULT 0,
  free_above_cents integer,
  currency text NOT NULL DEFAULT 'MYR',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.shipping_rates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "shipping read" ON public.shipping_rates FOR SELECT TO authenticated USING (true);
CREATE POLICY "shipping admin write" ON public.shipping_rates FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

INSERT INTO public.shipping_rates (region, rate_cents, free_above_cents, currency)
VALUES ('MY', 1000, 20000, 'MYR'),
       ('INTL', 5000, NULL, 'MYR')
ON CONFLICT (region) DO NOTHING;

-- Manual payments storage bucket (private)
INSERT INTO storage.buckets (id, name, public)
VALUES ('manual-payments', 'manual-payments', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "manual-payments owner read" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'manual-payments' AND (auth.uid()::text = (storage.foldername(name))[1] OR has_role(auth.uid(), 'admin'::app_role)));

CREATE POLICY "manual-payments owner upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'manual-payments' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "manual-payments owner delete" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'manual-payments' AND (auth.uid()::text = (storage.foldername(name))[1] OR has_role(auth.uid(), 'admin'::app_role)));

-- Indexes
CREATE INDEX IF NOT EXISTS idx_products_active_created ON public.products (is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON public.cart_items (cart_id);
CREATE INDEX IF NOT EXISTS idx_orders_user_created ON public.orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments (order_id);

-- Recompute order totals from order_items while pending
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
BEGIN
  SELECT status, shipping_country INTO _status, _country FROM public.orders WHERE id = _order_id;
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

  UPDATE public.orders SET
    subtotal_cents = _subtotal,
    shipping_cents = _shipping,
    total_cents = _subtotal + _shipping,
    updated_at = now()
  WHERE id = _order_id;

  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_order_items_totals ON public.order_items;
CREATE TRIGGER trg_order_items_totals
AFTER INSERT OR UPDATE OR DELETE ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.orders_recompute_totals();

-- Allow user to update own pending orders during checkout (shipping info)
DROP POLICY IF EXISTS "orders update own pending" ON public.orders;
CREATE POLICY "orders update own pending" ON public.orders FOR UPDATE TO authenticated
USING (user_id = auth.uid() AND status IN ('pending'::order_status, 'pending_review'::order_status))
WITH CHECK (user_id = auth.uid());
