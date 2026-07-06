
-- ============================================================
-- CH1: GWP + Barakah gift offers
-- ============================================================
CREATE TABLE IF NOT EXISTS public.store_gwp_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  active boolean NOT NULL DEFAULT false,
  title text NOT NULL DEFAULT 'Free gift at threshold',
  reward_type text NOT NULL CHECK (reward_type IN ('product','barakah')),
  threshold_cents integer NOT NULL CHECK (threshold_cents > 0),
  currency text NOT NULL DEFAULT 'MYR',
  gift_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  gift_variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  barakah_amount_cents integer,
  copy_progress text,
  copy_unlocked text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.store_gwp_offers TO anon, authenticated;
GRANT ALL ON public.store_gwp_offers TO service_role;
ALTER TABLE public.store_gwp_offers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "gwp public read active"
  ON public.store_gwp_offers FOR SELECT
  USING (active = true);

CREATE POLICY "gwp admin all"
  ON public.store_gwp_offers FOR ALL
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- ============================================================
-- CH2: Volume tier discounts
-- ============================================================
CREATE TABLE IF NOT EXISTS public.store_volume_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid REFERENCES public.products(id) ON DELETE CASCADE, -- NULL = store-wide
  min_qty integer NOT NULL CHECK (min_qty >= 2),
  discount_pct integer NOT NULL CHECK (discount_pct BETWEEN 1 AND 40),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, min_qty)
);

GRANT SELECT ON public.store_volume_tiers TO anon, authenticated;
GRANT ALL ON public.store_volume_tiers TO service_role;
ALTER TABLE public.store_volume_tiers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "volume tiers public read active"
  ON public.store_volume_tiers FOR SELECT
  USING (active = true);

CREATE POLICY "volume tiers admin all"
  ON public.store_volume_tiers FOR ALL
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- ============================================================
-- CH3: Promo banner (sitewide, real windows, feature-flag gated)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.store_promo_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  headline text NOT NULL,
  subtext text,
  link_url text,
  link_label text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT false,
  dismissible boolean NOT NULL DEFAULT true,
  variant text NOT NULL DEFAULT 'obsidian' CHECK (variant IN ('obsidian','gold','emerald')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

GRANT SELECT ON public.store_promo_banners TO anon, authenticated;
GRANT ALL ON public.store_promo_banners TO service_role;
ALTER TABLE public.store_promo_banners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "banner public read active"
  ON public.store_promo_banners FOR SELECT
  USING (active = true AND now() BETWEEN starts_at AND ends_at);

CREATE POLICY "banner admin all"
  ON public.store_promo_banners FOR ALL
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- ============================================================
-- Barakah fund ledger (append-only when GWP-barakah fires)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.barakah_fund_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  offer_id uuid REFERENCES public.store_gwp_offers(id) ON DELETE SET NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL DEFAULT 'MYR',
  source text NOT NULL DEFAULT 'gwp_offer',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, offer_id)
);

GRANT SELECT, INSERT ON public.barakah_fund_ledger TO authenticated;
GRANT ALL ON public.barakah_fund_ledger TO service_role;
ALTER TABLE public.barakah_fund_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY "barakah ledger own read"
  ON public.barakah_fund_ledger FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role));

-- No client INSERT policy: writes only via server (service_role) after
-- verified checkout / webhook.

CREATE INDEX IF NOT EXISTS idx_barakah_ledger_created ON public.barakah_fund_ledger (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_volume_tiers_product ON public.store_volume_tiers (product_id) WHERE active;

-- ============================================================
-- Helpers
-- ============================================================
-- Real AOV over the trailing window from payment_success events.
CREATE OR REPLACE FUNCTION public.store_recent_aov_cents(_days integer DEFAULT 60)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(AVG(amount_cents)::int, 0)
  FROM public.store_events
  WHERE event = 'payment_success'
    AND created_at >= now() - make_interval(days => _days)
    AND amount_cents IS NOT NULL
    AND amount_cents > 0
$$;

REVOKE ALL ON FUNCTION public.store_recent_aov_cents(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.store_recent_aov_cents(integer) TO anon, authenticated, service_role;

-- Suggested GWP threshold: real AOV * 1.20, snapped to nearest 500 cents.
CREATE OR REPLACE FUNCTION public.store_suggested_gwp_threshold_cents(_days integer DEFAULT 60)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _aov integer;
  _threshold integer;
BEGIN
  _aov := COALESCE(public.store_recent_aov_cents(_days), 0);
  IF _aov <= 0 THEN
    RETURN 25000; -- MYR 250 sane fallback
  END IF;
  _threshold := (_aov * 120) / 100;
  RETURN GREATEST(500, ((_threshold + 499) / 500) * 500);
END;
$$;

REVOKE ALL ON FUNCTION public.store_suggested_gwp_threshold_cents(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.store_suggested_gwp_threshold_cents(integer) TO anon, authenticated, service_role;

-- updated_at triggers
CREATE OR REPLACE FUNCTION public.tg_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_gwp_touch ON public.store_gwp_offers;
CREATE TRIGGER trg_gwp_touch BEFORE UPDATE ON public.store_gwp_offers
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

DROP TRIGGER IF EXISTS trg_tiers_touch ON public.store_volume_tiers;
CREATE TRIGGER trg_tiers_touch BEFORE UPDATE ON public.store_volume_tiers
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

DROP TRIGGER IF EXISTS trg_banner_touch ON public.store_promo_banners;
CREATE TRIGGER trg_banner_touch BEFORE UPDATE ON public.store_promo_banners
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
