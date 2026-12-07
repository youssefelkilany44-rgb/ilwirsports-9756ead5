-- Store future-proof Phase 2: widen products.product_kind to the eight
-- catalogue kinds. Adds the four named kinds from the 2026-12-07 audit
-- (bundle, preorder, service_event, gift_card), each mapped to the existing
-- capability atoms in src/lib/product-capabilities.ts (KIND_DEFAULTS).
-- 'subscription' stays out of the catalogue on purpose: the capability
-- resolver refuses subscription billing for catalogue kinds
-- (billing_model_subscription_not_supported).
--
-- Guarded on pg_constraint so a re-run is a no-op; NOT VALID + VALIDATE
-- avoids a long ACCESS EXCLUSIVE scan (existing rows all satisfy the wider
-- set, so validation is immediate). Mirrors 20261003100000_omni_store_capabilities.sql.
--
-- Applied MANUALLY via the Lovable SQL editor (migrations are never
-- auto-applied from GitHub pushes).

DO $$
DECLARE
  _def text;
BEGIN
  SELECT pg_get_constraintdef(c.oid) INTO _def
  FROM pg_constraint c
  WHERE c.conrelid = 'public.products'::regclass
    AND c.conname = 'products_product_kind_check';

  IF _def IS NULL OR _def NOT LIKE '%gift_card%' THEN
    ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_product_kind_check;
    ALTER TABLE public.products
      ADD CONSTRAINT products_product_kind_check
      CHECK (product_kind = ANY (ARRAY[
        'physical','power_up','digital_download','external_link',
        'bundle','preorder','service_event','gift_card'
      ]))
      NOT VALID;
    ALTER TABLE public.products VALIDATE CONSTRAINT products_product_kind_check;
  END IF;
END $$;
