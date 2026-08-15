REVOKE SELECT ON public.profiles FROM anon, authenticated;

GRANT SELECT (
  id, username, display_name, avatar_url, bio, bio_public, city,
  is_public, is_verified, verified_at, verification_celebrated_at,
  display_tier, can_organize, organizer_approved_at, onboarded, onboarded_at,
  journey_dismissed_at, jersey_size, fit_pref, created_at, updated_at
) ON public.profiles TO anon, authenticated;

GRANT INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

DROP POLICY IF EXISTS "products read" ON public.products;
CREATE POLICY "products read" ON public.products
  FOR SELECT TO authenticated
  USING (
    (
      is_active = true
      AND status = 'published'::store_entity_status
      AND archived_at IS NULL
      AND draft_of IS NULL
      AND (publish_at IS NULL OR publish_at <= now())
    )
    OR has_role(auth.uid(), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "variants read" ON public.product_variants;
CREATE POLICY "variants read" ON public.product_variants
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_variants.product_id
        AND p.is_active = true
        AND p.status = 'published'::store_entity_status
        AND p.archived_at IS NULL
        AND p.draft_of IS NULL
        AND (p.publish_at IS NULL OR p.publish_at <= now())
    )
    OR has_role(auth.uid(), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "product packages authed read" ON public.product_packages;
CREATE POLICY "product packages authed read" ON public.product_packages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_packages.product_id
        AND p.is_active = true
        AND p.status = 'published'::store_entity_status
        AND p.archived_at IS NULL
        AND p.draft_of IS NULL
        AND (p.publish_at IS NULL OR p.publish_at <= now())
    )
    OR has_role(auth.uid(), 'admin'::app_role)
  );