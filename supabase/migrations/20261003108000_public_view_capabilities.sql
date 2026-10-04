-- Spec 015 FR-A01/FR-A02/FR-A03 — expose the capability columns on the public
-- catalogue view.
--
-- WHY: the storefront never reads `products` directly; it reads
-- `public.store_public_products`. A column that is not on the view is invisible
-- to the PDP, the storefront grid and the feed, so the capability columns added
-- by 20261003100000 would otherwise be unreachable from the customer surface
-- (this is the same trap that killed the badge system once — see the note in
-- src/components/store/useStorefrontData.ts).
--
-- The view is REPLACED, not redefined: the projection below is the live
-- definition plus the new columns, and the WHERE clause is copied verbatim so
-- the published/visible filter cannot drift.
--
-- ORDERING: this file is part of the same forward-only train as
-- 20261003100000. Apply the SQL before the code that reads these columns is
-- published (see supabase/migrations/OWNER-APPLY-RUNBOOK-015.md).

BEGIN;
SET LOCAL lock_timeout = '5s';

-- Phase C (C9): CREATE OR REPLACE VIEW resets reloptions, so the
-- security_barrier set by 20260926160000 must be re-stated or it is dropped.
CREATE OR REPLACE VIEW public.store_public_products WITH (security_barrier = true) AS
 SELECT id,
    slug,
    title,
    description,
    price_cents,
    compare_at_price_cents,
    currency,
    club_id,
    collection_id,
    is_active,
    status,
    publish_at,
    preorder,
    drop_at,
    sort,
    spin_frames,
    early_access_until,
    upsell_product_id,
    video_url,
    video_poster_url,
    video_aspect,
    video_width,
    video_height,
    unlock_level,
    faq,
    pillars,
    primary_media,
    product_kind,
    catalog_visible,
    thumb_url,
    created_at,
    updated_at,
    store_public_product_metadata(metadata, product_kind) AS metadata,
    customer_input_schema,
    -- Spec 015 capability columns. Null means "use the kind default"; the
    -- resolver (src/lib/product-capabilities.ts) is the only reader.
    fulfillment_type,
    billing_model,
    inventory_policy,
    delivery_method,
    payment_policy,
    -- external_url is only reachable on a PUBLISHED, catalog-visible row
    -- because of the WHERE clause below, so an unpublished draft link can
    -- never leak through the public surface.
    external_url,
    requires_package,
    free_claim_limit,
    download_limit
   FROM public.products p
  WHERE is_active = true AND status = 'published'::store_entity_status AND archived_at IS NULL AND draft_of IS NULL AND (publish_at IS NULL OR publish_at <= now()) AND (catalog_visible = true OR product_kind = 'power_up'::text);

COMMENT ON VIEW public.store_public_products IS
  'Public storefront catalogue. Published + catalog-visible rows only (power_up bypasses visibility). Spec 015 added the capability columns (fulfillment/billing/inventory/delivery/payment, external_url, requires_package, free_claim_limit, download_limit).';

-- The view is a projection; it must never be writable.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.store_public_products FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.store_public_products TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
