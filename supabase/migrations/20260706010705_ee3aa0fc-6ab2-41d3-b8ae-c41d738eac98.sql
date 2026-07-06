
-- STORE PASS H+: audit log + banner analytics + gift variant rotation

-- 1) Rotation of specific free-gift variants on GWP offers
ALTER TABLE public.store_gwp_offers
  ADD COLUMN IF NOT EXISTS gift_variant_rotation uuid[] NOT NULL DEFAULT '{}'::uuid[];

-- 2) Audit log: every GWP/Barakah/volume-tier evaluation
CREATE TABLE IF NOT EXISTS public.store_offer_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  cart_id uuid REFERENCES public.carts(id) ON DELETE SET NULL,
  source text NOT NULL,                    -- 'cart_preview' | 'checkout'
  subtotal_cents integer NOT NULL DEFAULT 0,
  gwp_offer_id uuid REFERENCES public.store_gwp_offers(id) ON DELETE SET NULL,
  gwp_reached boolean NOT NULL DEFAULT false,
  gwp_gift_variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  barakah_cents integer NOT NULL DEFAULT 0,
  volume_discount_cents integer NOT NULL DEFAULT 0,
  applied_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.store_offer_evaluations TO authenticated;
GRANT ALL    ON public.store_offer_evaluations TO service_role;
ALTER TABLE public.store_offer_evaluations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "offer_evals_admin_read" ON public.store_offer_evaluations;
CREATE POLICY "offer_evals_admin_read"
  ON public.store_offer_evaluations FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE INDEX IF NOT EXISTS idx_store_offer_evaluations_created_at
  ON public.store_offer_evaluations (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_offer_evaluations_order_id
  ON public.store_offer_evaluations (order_id);

-- 3) Promo banner analytics events (impressions + clicks)
CREATE TABLE IF NOT EXISTS public.store_banner_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  banner_id uuid NOT NULL REFERENCES public.store_promo_banners(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('impression','click')),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  session_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.store_banner_events TO anon, authenticated;
GRANT ALL ON public.store_banner_events TO service_role;
ALTER TABLE public.store_banner_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "banner_events_insert_all" ON public.store_banner_events;
CREATE POLICY "banner_events_insert_all"
  ON public.store_banner_events FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);
DROP POLICY IF EXISTS "banner_events_admin_read" ON public.store_banner_events;
CREATE POLICY "banner_events_admin_read"
  ON public.store_banner_events FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE INDEX IF NOT EXISTS idx_store_banner_events_banner_created
  ON public.store_banner_events (banner_id, created_at DESC);
