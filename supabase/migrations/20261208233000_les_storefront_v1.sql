-- LES v1 (Little Egypt Shop storefront at /littleegyptshop): store scoping.
--
-- Adds store_slug to products and orders (default 'ilwir' = existing rows,
-- zero behavior change), keeps the ILWIR public catalogue exclusive to
-- store_slug='ilwir', and adds a separate public catalogue view for LES.
-- Checkout/HitPay logic is untouched; LES payment wiring is a separate,
-- reported change.
--
-- NOTE (runbook): apply manually in the Lovable SQL editor; GitHub pushes do
-- not auto-apply migrations.

BEGIN;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS store_slug text NOT NULL DEFAULT 'ilwir';
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS store_slug text NOT NULL DEFAULT 'ilwir';

CREATE INDEX IF NOT EXISTS products_store_scope_idx
  ON public.products (store_slug, status, catalog_visible);
CREATE INDEX IF NOT EXISTS orders_store_scope_idx
  ON public.orders (store_slug);

-- ILWIR public catalogue: unchanged projection, now explicitly store-scoped.
CREATE OR REPLACE VIEW public.store_public_products WITH (security_barrier = true) AS
 SELECT id, slug, title, description, price_cents, compare_at_price_cents,
    currency, club_id, collection_id, is_active, status, publish_at, preorder,
    drop_at, sort, spin_frames, early_access_until, upsell_product_id,
    video_url, video_poster_url, video_aspect, video_width, video_height,
    unlock_level, faq, pillars, primary_media, product_kind, catalog_visible,
    thumb_url, created_at, updated_at,
    store_public_product_metadata(metadata, product_kind) AS metadata,
    customer_input_schema,
    fulfillment_type, billing_model, inventory_policy, delivery_method,
    payment_policy, external_url, requires_package, free_claim_limit,
    download_limit
   FROM public.products p
  WHERE is_active = true
    AND status = 'published'::store_entity_status
    AND archived_at IS NULL
    AND draft_of IS NULL
    AND (publish_at IS NULL OR publish_at <= now())
    AND (catalog_visible = true OR product_kind = 'power_up'::text)
    AND store_slug = 'ilwir';

COMMENT ON VIEW public.store_public_products IS
  'Public storefront catalogue (ILWIR store only, store_slug=ilwir). Published + catalog-visible rows (power_up bypasses visibility). Spec 015 capability columns included.';

-- LES public catalogue: same projection, scoped to the Little Egypt Shop.
CREATE OR REPLACE VIEW public.les_public_products WITH (security_barrier = true) AS
 SELECT id, slug, title, description, price_cents, compare_at_price_cents,
    currency, club_id, collection_id, is_active, status, publish_at, preorder,
    drop_at, sort, spin_frames, early_access_until, upsell_product_id,
    video_url, video_poster_url, video_aspect, video_width, video_height,
    unlock_level, faq, pillars, primary_media, product_kind, catalog_visible,
    thumb_url, created_at, updated_at,
    store_public_product_metadata(metadata, product_kind) AS metadata,
    customer_input_schema,
    fulfillment_type, billing_model, inventory_policy, delivery_method,
    payment_policy, external_url, requires_package, free_claim_limit,
    download_limit
   FROM public.products p
  WHERE is_active = true
    AND status = 'published'::store_entity_status
    AND archived_at IS NULL
    AND draft_of IS NULL
    AND (publish_at IS NULL OR publish_at <= now())
    AND catalog_visible = true
    AND store_slug = 'littleegyptshop';

COMMENT ON VIEW public.les_public_products IS
  'Little Egypt Shop public catalogue (store_slug=littleegyptshop). Published + catalog-visible rows only.';

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.les_public_products FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.les_public_products TO anon, authenticated;

-- Placeholder seed: 4 Set-folder products. status='draft', is_active=false,
-- catalog_visible=false, price_cents=0: invisible everywhere and NOT
-- purchasable (a published price-0 row would be a free claim). Real names,
-- prices, finishes and sizes drop in later; thumb_url points at the
-- repo-committed set photo so the rows are already complete once priced.
INSERT INTO public.products
  (slug, title, description, price_cents, currency, is_active, status,
   catalog_visible, product_kind, store_slug, thumb_url, primary_media, metadata)
VALUES
  ('les-set-01', 'Set 01', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-01.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-03', 'Set 03', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-03.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-04', 'Set 04', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-04.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-05', 'Set 05', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-05.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
