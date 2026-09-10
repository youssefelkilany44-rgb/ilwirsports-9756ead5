-- 1. Security definer views -> security invoker
-- Wrapper so the public product view no longer needs raw metadata access.
CREATE OR REPLACE FUNCTION public.store_public_product_metadata_by_id(p_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  select public.store_public_product_metadata(p.metadata, p.product_kind)
  from public.products p
  where p.id = p_id
    and p.is_active = true
    and p.status = 'published'::store_entity_status
    and p.archived_at is null
    and p.draft_of is null
    and (p.publish_at is null or p.publish_at <= now())
$$;
REVOKE ALL ON FUNCTION public.store_public_product_metadata_by_id(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.store_public_product_metadata_by_id(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.store_public_product_metadata(jsonb, text) TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.store_public_products AS
 SELECT id, slug, title, description, price_cents, compare_at_price_cents, currency,
    club_id, collection_id, is_active, status, publish_at, preorder, drop_at, sort,
    spin_frames, early_access_until, upsell_product_id, video_url, video_poster_url,
    video_aspect, video_width, video_height, unlock_level, faq, pillars, primary_media,
    product_kind, catalog_visible, thumb_url, created_at, updated_at,
    public.store_public_product_metadata_by_id(id) AS metadata
   FROM public.products p
  WHERE is_active = true
    AND status = 'published'::store_entity_status
    AND archived_at IS NULL
    AND draft_of IS NULL
    AND (publish_at IS NULL OR publish_at <= now())
    AND (catalog_visible = true OR product_kind = 'power_up'::text);

ALTER VIEW public.honours_balance SET (security_invoker = true);
ALTER VIEW public.store_public_products SET (security_invoker = true);
ALTER VIEW public.store_public_product_images SET (security_invoker = true);
ALTER VIEW public.store_public_product_variants SET (security_invoker = true);
ALTER VIEW public.store_public_product_packages SET (security_invoker = true);

-- Column-scoped base-table reads so the invoker views resolve without ever
-- exposing private columns (cost, raw metadata, drafts).
GRANT SELECT (id, slug, title, description, price_cents, compare_at_price_cents, currency,
  club_id, collection_id, is_active, status, publish_at, preorder, drop_at, sort, spin_frames,
  early_access_until, upsell_product_id, video_url, video_poster_url, video_aspect, video_width,
  video_height, unlock_level, faq, pillars, primary_media, product_kind, catalog_visible,
  thumb_url, created_at, updated_at, archived_at, draft_of) ON public.products TO anon, authenticated;
GRANT SELECT (id, product_id, url, alt, "position") ON public.product_images TO anon, authenticated;
GRANT SELECT (id, product_id, package_id, sku, size, color, price_cents, stock, sort) ON public.product_variants TO anon, authenticated;
GRANT SELECT (id, product_id, code, title, included_items, price_cents, campaign_eligible, sort) ON public.product_packages TO anon, authenticated;

DROP POLICY IF EXISTS "products public read" ON public.products;
CREATE POLICY "products public read" ON public.products
  FOR SELECT TO anon
  USING (is_active = true AND status = 'published'::store_entity_status
         AND archived_at IS NULL AND draft_of IS NULL
         AND (publish_at IS NULL OR publish_at <= now()));

-- 2. manual-payments: one unambiguous shape per policy.
-- Store order receipts are "<user_id>/<file>" (1 folder segment); session
-- receipts are "<session_id>/<user_id>/<file>" (2 segments). Pinning the
-- segment count makes the two conventions mutually exclusive.
DROP POLICY IF EXISTS "manual payments insert own" ON storage.objects;
DROP POLICY IF EXISTS "manual payments read own" ON storage.objects;
DROP POLICY IF EXISTS "manual-payments owner upload" ON storage.objects;
DROP POLICY IF EXISTS "manual_payments_host_read" ON storage.objects;
DROP POLICY IF EXISTS "owner_delete_manual_payments" ON storage.objects;
DROP POLICY IF EXISTS "owner_read_manual_payments" ON storage.objects;
DROP POLICY IF EXISTS "owner_update_manual_payments" ON storage.objects;
DROP POLICY IF EXISTS "owner_write_manual_payments" ON storage.objects;

CREATE POLICY "manual_payments_owner_insert" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'manual-payments' AND (
  (array_length(storage.foldername(name), 1) = 1 AND (storage.foldername(name))[1] = auth.uid()::text)
  OR (array_length(storage.foldername(name), 1) = 2 AND (storage.foldername(name))[2] = auth.uid()::text)
));

CREATE POLICY "manual_payments_owner_read" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'manual-payments' AND (
  (array_length(storage.foldername(name), 1) = 1 AND (storage.foldername(name))[1] = auth.uid()::text)
  OR (array_length(storage.foldername(name), 1) = 2 AND (storage.foldername(name))[2] = auth.uid()::text)
));

CREATE POLICY "manual_payments_owner_update" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'manual-payments' AND (
  (array_length(storage.foldername(name), 1) = 1 AND (storage.foldername(name))[1] = auth.uid()::text)
  OR (array_length(storage.foldername(name), 1) = 2 AND (storage.foldername(name))[2] = auth.uid()::text)
))
WITH CHECK (bucket_id = 'manual-payments' AND (
  (array_length(storage.foldername(name), 1) = 1 AND (storage.foldername(name))[1] = auth.uid()::text)
  OR (array_length(storage.foldername(name), 1) = 2 AND (storage.foldername(name))[2] = auth.uid()::text)
));

CREATE POLICY "manual_payments_owner_delete" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'manual-payments' AND (
  (array_length(storage.foldername(name), 1) = 1 AND (storage.foldername(name))[1] = auth.uid()::text)
  OR (array_length(storage.foldername(name), 1) = 2 AND (storage.foldername(name))[2] = auth.uid()::text)
));

CREATE POLICY "manual_payments_host_read" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'manual-payments'
  AND array_length(storage.foldername(name), 1) = 2
  AND EXISTS (SELECT 1 FROM public.sessions s
              WHERE s.id::text = (storage.foldername(name))[1] AND s.host_id = auth.uid()));

-- 3. pwa_install_events: no more unowned anonymous writes of arbitrary rows.
DROP POLICY IF EXISTS "pwa events insert anyone" ON public.pwa_install_events;
DROP POLICY IF EXISTS "pwa_install_events insert any" ON public.pwa_install_events;
CREATE POLICY "pwa_install_events_insert_own" ON public.pwa_install_events
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    (user_id IS NULL OR user_id = auth.uid())
    AND char_length(event) <= 64
    AND (platform IS NULL OR char_length(platform) <= 32)
    AND (browser IS NULL OR char_length(browser) <= 32)
  );

-- 4. session_email_dispatches carries recipient emails: stop broadcasting it.
ALTER PUBLICATION supabase_realtime DROP TABLE public.session_email_dispatches;