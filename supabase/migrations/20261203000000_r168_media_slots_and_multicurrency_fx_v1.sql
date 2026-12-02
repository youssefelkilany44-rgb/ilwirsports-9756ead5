-- R168: Reconcile store_product_media_slots + product_packages/product_variants image_id + orders multi-currency FX columns
-- Forward-only, idempotent, additive only.

SET lock_timeout = '8s';

-- 1. Ensure product_packages & product_variants support explicit variant/package hero image binding
ALTER TABLE public.product_packages
  ADD COLUMN IF NOT EXISTS image_id uuid REFERENCES public.product_images(id) ON DELETE SET NULL;

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS image_id uuid REFERENCES public.product_images(id) ON DELETE SET NULL;

-- 2. Reconcile store_product_media_slots if missing on live DB (42P01 drift closure)
CREATE TABLE IF NOT EXISTS public.store_product_media_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  slot_key text NOT NULL,
  media_url text NOT NULL,
  alt_text text,
  package_id uuid REFERENCES public.product_packages(id) ON DELETE SET NULL,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, slot_key)
);

ALTER TABLE public.store_product_media_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_product_media_slots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.store_product_media_slots TO anon, authenticated;

DO $$
BEGIN
  DROP POLICY IF EXISTS "store_product_media_slots_public_read" ON public.store_product_media_slots;
  CREATE POLICY "store_product_media_slots_public_read"
    ON public.store_product_media_slots
    FOR SELECT
    TO anon, authenticated
    USING (true);
END $$;

-- 3. Multi-currency FX snapshot columns on public.orders (single MYR base truth)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS base_currency text NOT NULL DEFAULT 'MYR',
  ADD COLUMN IF NOT EXISTS fx_rate_snapshot jsonb;
