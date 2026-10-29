-- Parcel weight and dimensions for marketplace batch upload (TikTok Shop / Shopee).
--
-- Why: the seller-centre batch templates require a shipping weight and package
-- dimensions per SKU. The catalogue had no such columns, so the exporter could
-- only emit zeros — which marketplaces reject or mis-price.
--
-- Granularity (owner decision 2026-10-30): product-level default, nullable
-- per-variant override. A size-L shirt can ship heavier without forcing every
-- variant to repeat the same numbers.
--
-- Digital goods are NOT flagged here: `products.fulfillment_type` already
-- carries 'physical' | 'digital' | 'service' | 'entitlement' | 'bundle' | 'none'.
-- The exporter requires parcel data only for physical / requires_package rows.
--
-- Forward-only. No backfill: a guessed weight is worse than a refused row.

BEGIN;

SET LOCAL lock_timeout = '8s';

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS weight_g integer,
  ADD COLUMN IF NOT EXISTS length_cm integer,
  ADD COLUMN IF NOT EXISTS width_cm integer,
  ADD COLUMN IF NOT EXISTS height_cm integer;

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS weight_g integer,
  ADD COLUMN IF NOT EXISTS length_cm integer,
  ADD COLUMN IF NOT EXISTS width_cm integer,
  ADD COLUMN IF NOT EXISTS height_cm integer;

-- Positive values only. NULL means "not captured yet" and is refused at export.
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_parcel_positive_check;
ALTER TABLE public.products ADD CONSTRAINT products_parcel_positive_check CHECK (
  (weight_g IS NULL OR weight_g > 0) AND
  (length_cm IS NULL OR length_cm > 0) AND
  (width_cm IS NULL OR width_cm > 0) AND
  (height_cm IS NULL OR height_cm > 0)
);

ALTER TABLE public.product_variants DROP CONSTRAINT IF EXISTS product_variants_parcel_positive_check;
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_parcel_positive_check CHECK (
  (weight_g IS NULL OR weight_g > 0) AND
  (length_cm IS NULL OR length_cm > 0) AND
  (width_cm IS NULL OR width_cm > 0) AND
  (height_cm IS NULL OR height_cm > 0)
);

COMMENT ON COLUMN public.products.weight_g IS
  'Default parcel weight in grams. Variant weight_g overrides it. Required for physical marketplace export.';
COMMENT ON COLUMN public.products.length_cm IS
  'Default parcel length in cm. Variant length_cm overrides it.';
COMMENT ON COLUMN public.product_variants.weight_g IS
  'Per-SKU weight override in grams. NULL falls back to products.weight_g.';

COMMIT;

NOTIFY pgrst, 'reload schema';
