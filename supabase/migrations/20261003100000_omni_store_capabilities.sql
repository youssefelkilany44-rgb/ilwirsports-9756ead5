-- 015 T010 — Omni-store capability columns (FR-A01/FR-A02).
--
-- Forward-only, idempotent. Adds the nullable capability override columns to
-- public.products (atom CHECKs copied VERBATIM from src/lib/product-capabilities.ts),
-- widens the product_kind CHECK to the four catalogue kinds, adds the singleton
-- public.store_settings row (mirrors public.store_deployment), and backfills
-- requires_package=true for the one slug that used to be hard-coded in code.
--
-- No GRANT changes on public.products. The store_public_products view is NOT touched.
-- billing_model deliberately keeps 'subscription' in its CHECK: the closed atom set
-- in product-capabilities.ts lists it as valid and the publish gate refuses it in
-- code — the database must not be the thing that refuses it.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- 1) Capability override columns + storefront toggles on public.products.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS fulfillment_type text,
  ADD COLUMN IF NOT EXISTS billing_model text,
  ADD COLUMN IF NOT EXISTS inventory_policy text,
  ADD COLUMN IF NOT EXISTS delivery_method text,
  ADD COLUMN IF NOT EXISTS payment_policy text,
  ADD COLUMN IF NOT EXISTS external_url text,
  ADD COLUMN IF NOT EXISTS requires_package boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS free_claim_limit int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS download_limit int NOT NULL DEFAULT 5;

-- Closed atom sets (verbatim from FULFILLMENT_TYPES / BILLING_MODELS /
-- INVENTORY_POLICIES / DELIVERY_METHODS / PAYMENT_POLICIES). A declared value
-- outside its set is refused by the resolver, not silently defaulted.
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_fulfillment_type_check;
ALTER TABLE public.products ADD CONSTRAINT products_fulfillment_type_check
  CHECK (fulfillment_type IS NULL OR fulfillment_type = ANY (ARRAY['physical','digital','service','entitlement','bundle','none']));

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_billing_model_check;
ALTER TABLE public.products ADD CONSTRAINT products_billing_model_check
  CHECK (billing_model IS NULL OR billing_model = ANY (ARRAY['free','one_time','subscription']));

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_inventory_policy_check;
ALTER TABLE public.products ADD CONSTRAINT products_inventory_policy_check
  CHECK (inventory_policy IS NULL OR inventory_policy = ANY (ARRAY['finite','preorder','unlimited','none']));

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_delivery_method_check;
ALTER TABLE public.products ADD CONSTRAINT products_delivery_method_check
  CHECK (delivery_method IS NULL OR delivery_method = ANY (ARRAY['shipping','download','account_unlock','event_access','none']));

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_payment_policy_check;
ALTER TABLE public.products ADD CONSTRAINT products_payment_policy_check
  CHECK (payment_policy IS NULL OR payment_policy = ANY (ARRAY['external_provider','apple_iap','google_play','none']));

-- external_url is https only (required iff kind='external_link' is enforced by the
-- publish gate, not here — the column stays nullable for every other kind).
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_external_url_check;
ALTER TABLE public.products ADD CONSTRAINT products_external_url_check
  CHECK (external_url IS NULL OR external_url ~ '^https://');

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_free_claim_limit_check;
ALTER TABLE public.products ADD CONSTRAINT products_free_claim_limit_check
  CHECK (free_claim_limit BETWEEN 1 AND 100);

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_download_limit_check;
ALTER TABLE public.products ADD CONSTRAINT products_download_limit_check
  CHECK (download_limit BETWEEN 1 AND 100);

-- 2) Widen product_kind to the four catalogue kinds. Guarded on pg_constraint so a
-- re-run is a no-op; NOT VALID + VALIDATE avoids a long ACCESS EXCLUSIVE scan while
-- the constraint is built (existing rows are all physical/power_up, so it validates
-- immediately).
DO $$
DECLARE
  _def text;
BEGIN
  SELECT pg_get_constraintdef(c.oid) INTO _def
  FROM pg_constraint c
  WHERE c.conrelid = 'public.products'::regclass
    AND c.conname = 'products_product_kind_check';

  IF _def IS NULL OR _def NOT LIKE '%digital_download%' THEN
    ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_product_kind_check;
    ALTER TABLE public.products
      ADD CONSTRAINT products_product_kind_check
      CHECK (product_kind = ANY (ARRAY['physical','power_up','digital_download','external_link']))
      NOT VALID;
    ALTER TABLE public.products VALIDATE CONSTRAINT products_product_kind_check;
  END IF;
END $$;

-- 3) Singleton storefront settings row (mirrors public.store_deployment).
-- Verified before writing: no migration and no code creates store_settings, and no
-- code reads min_badge_paid_units / delivery_window_text / returns_policy_text, so
-- these columns belong here (not on store_deployment).
CREATE TABLE IF NOT EXISTS public.store_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  min_badge_paid_units int NOT NULL DEFAULT 10,
  delivery_window_text jsonb,
  returns_policy_text jsonb,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.store_settings (id) VALUES (true) ON CONFLICT DO NOTHING;

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.store_settings TO anon, authenticated;
GRANT UPDATE ON public.store_settings TO authenticated;
GRANT ALL ON public.store_settings TO service_role;

-- Public storefront settings: anyone may read; only admins may write.
DROP POLICY IF EXISTS "store_settings read public" ON public.store_settings;
CREATE POLICY "store_settings read public" ON public.store_settings
  FOR SELECT TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "store_settings admin write" ON public.store_settings;
CREATE POLICY "store_settings admin write" ON public.store_settings
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 4) Backfill: the only slug that previously hard-coded package gating.
UPDATE public.products
   SET requires_package = true
 WHERE slug = 'ilwir-obsidian-energy'
   AND requires_package IS DISTINCT FROM true;

COMMIT;
