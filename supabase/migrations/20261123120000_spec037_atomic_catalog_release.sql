-- Spec037: atomic, role-gated catalog release. Replaces unsafe legacy bulk publish.
-- No data changes occur when this migration is installed; only a subsequent
-- authorized RPC call can publish merchant drafts. QA fixtures remain private.
-- The lock timeout makes conflicting edits fail closed instead of waiting indefinitely.
CREATE OR REPLACE FUNCTION public.deploy_store_live(_label text, _notes text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_version_id uuid;
  v_snapshot jsonb;
  v_merchant_drafts integer := 0;
  v_qa_drafts integer := 0;
BEGIN
  -- Store managers and moderators must never gain deploy via direct RPC.
  IF v_actor IS NULL OR NOT (
    COALESCE(public.has_role(v_actor, 'admin'::public.app_role), false)
    OR COALESCE(public.has_role(v_actor, 'super_admin'::public.app_role), false)
  ) THEN
    RAISE EXCEPTION 'SPEC037_STORE_DEPLOY_FORBIDDEN'
      USING ERRCODE = '42501';
  END IF;
  IF _label IS NULL OR length(btrim(_label)) = 0 OR length(_label) > 80
    OR length(COALESCE(_notes, '')) > 500 THEN
    RAISE EXCEPTION 'SPEC037_STORE_DEPLOY_INVALID_METADATA'
      USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('lock_timeout', '4s', true);
  -- Lock source tables before evaluating/publishing drafts and taking the
  -- version snapshot. Concurrent inserts/renames/stock edits cannot enter
  -- this release in the middle of the transaction.
  LOCK TABLE public.products, public.product_variants, public.product_images,
    public.store_collections, public.store_homepage_sections,
    public.product_xp_rules, public.discount_codes
    IN SHARE ROW EXCLUSIVE MODE;

  SELECT count(*) INTO v_qa_drafts
    FROM public.products p
   WHERE p.status IN ('draft', 'scheduled')
     AND (
       btrim(p.slug) ~* '^qa[-_]'
       OR left(lower(btrim(p.title)), 4) = '[qa]'
       OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])'
     );

  -- Product publication MUST go through product-authority.server.ts and
  -- publish-due-products; changing status directly skips readiness, atomic
  -- visibility flags and SEO/launch side effects (Spec019 FR-019-02).
  -- This RPC versions the already-published product catalog only.
  SELECT count(*) INTO v_merchant_drafts
    FROM public.products p
   WHERE p.status IN ('draft', 'scheduled')
     AND NOT (
       btrim(p.slug) ~* '^qa[-_]'
       OR left(lower(btrim(p.title)), 4) = '[qa]'
       OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])'
     );

  UPDATE public.store_collections c SET status = 'published'
   WHERE (c.status = 'draft'
     OR (c.status = 'scheduled' AND c.publish_at IS NOT NULL AND c.publish_at <= now()))
     AND NOT (btrim(c.slug) ~* '^qa[-_]' OR left(lower(btrim(COALESCE(c.title,''))), 4) = '[qa]');

  UPDATE public.store_homepage_sections s SET status = 'published'
   WHERE (s.status = 'draft'
     OR (s.status = 'scheduled' AND s.publish_at IS NOT NULL AND s.publish_at <= now()))
     AND NOT (left(lower(btrim(COALESCE(s.title,''))), 4) = '[qa]');

  SELECT jsonb_build_object(
    'products', COALESCE((SELECT jsonb_agg(p) FROM public.products p
      WHERE p.status = 'published'
        AND p.is_active IS TRUE
        AND (p.catalog_visible IS TRUE OR p.product_kind = 'power_up')
        AND p.archived_at IS NULL AND p.draft_of IS NULL
        AND (p.publish_at IS NULL OR p.publish_at <= now())
        AND NOT (btrim(p.slug) ~* '^qa[-_]'
          OR left(lower(btrim(p.title)), 4) = '[qa]'
          OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])')), '[]'::jsonb),
    'variants', COALESCE((SELECT jsonb_agg(v) FROM public.product_variants v
      JOIN public.products p ON p.id = v.product_id
      WHERE p.status = 'published'
        AND p.is_active IS TRUE
        AND (p.catalog_visible IS TRUE OR p.product_kind = 'power_up')
        AND p.archived_at IS NULL AND p.draft_of IS NULL
        AND (p.publish_at IS NULL OR p.publish_at <= now())
        AND NOT (btrim(p.slug) ~* '^qa[-_]'
          OR left(lower(btrim(p.title)), 4) = '[qa]'
          OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])')), '[]'::jsonb),
    'images', COALESCE((SELECT jsonb_agg(i) FROM public.product_images i
      JOIN public.products p ON p.id = i.product_id
      WHERE p.status = 'published'
        AND p.is_active IS TRUE
        AND (p.catalog_visible IS TRUE OR p.product_kind = 'power_up')
        AND p.archived_at IS NULL AND p.draft_of IS NULL
        AND (p.publish_at IS NULL OR p.publish_at <= now())
        AND NOT (btrim(p.slug) ~* '^qa[-_]'
          OR left(lower(btrim(p.title)), 4) = '[qa]'
          OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])')), '[]'::jsonb),
    'collections', COALESCE((SELECT jsonb_agg(c) FROM public.store_collections c
      WHERE c.status='published'
        AND NOT (btrim(c.slug) ~* '^qa[-_]' OR left(lower(btrim(COALESCE(c.title,''))), 4) = '[qa]')), '[]'::jsonb),
    'sections', COALESCE((SELECT jsonb_agg(s) FROM public.store_homepage_sections s
      WHERE s.status='published'
        AND NOT (left(lower(btrim(COALESCE(s.title,''))), 4) = '[qa]')), '[]'::jsonb),
    'xp_rules', COALESCE((SELECT jsonb_agg(x) FROM public.product_xp_rules x
      JOIN public.products p ON p.id = x.product_id
      WHERE p.status = 'published'
        AND p.is_active IS TRUE
        AND (p.catalog_visible IS TRUE OR p.product_kind = 'power_up')
        AND p.archived_at IS NULL AND p.draft_of IS NULL
        AND (p.publish_at IS NULL OR p.publish_at <= now())
        AND NOT (btrim(p.slug) ~* '^qa[-_]'
          OR left(lower(btrim(p.title)), 4) = '[qa]'
          OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])')), '[]'::jsonb),
    'discounts', COALESCE((SELECT jsonb_agg(d) FROM public.discount_codes d), '[]'::jsonb)
  ) INTO v_snapshot;

  INSERT INTO public.store_versions(label, notes, snapshot, created_by)
    VALUES (_label, _notes, v_snapshot, v_actor)
    RETURNING id INTO v_version_id;

  INSERT INTO public.store_deployment(id, active_version_id, updated_by, updated_at)
    VALUES (true, v_version_id, v_actor, now())
    ON CONFLICT (id) DO UPDATE
      SET active_version_id = EXCLUDED.active_version_id,
          updated_by = EXCLUDED.updated_by, updated_at = now();

  INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
    VALUES (v_actor, 'deploy', 'store_versions', v_version_id,
      jsonb_build_object('label', _label, 'notes', _notes,
        'merchant_products_awaiting_authority', v_merchant_drafts,
        'qa_product_drafts_preserved', v_qa_drafts));

  RETURN jsonb_build_object('ok', true, 'version_id', v_version_id,
    'merchant_products_awaiting_authority', v_merchant_drafts,
    'qa_product_drafts_preserved', v_qa_drafts);
END;
$$;

-- A caller obtains EXECUTE, but authorization is enforced *inside* the
-- SECURITY DEFINER function against the authenticated JWT principal.
REVOKE ALL ON FUNCTION public.deploy_store_live(text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deploy_store_live(text,text) TO authenticated;

-- Defense in depth: not even a privileged service-role atomic-publish call,
-- import, or subsequent status flip may make an explicitly named QA fixture live.
-- Existing inactive/archived QA rows remain available for internal testing.
DO $qa_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.products'::regclass
      AND conname = 'spec037_qa_fixture_cannot_go_live'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT spec037_qa_fixture_cannot_go_live
      CHECK (NOT (
        (btrim(slug) ~* '^qa[-_]'
         OR left(lower(btrim(title)), 4) = '[qa]'
         OR btrim(title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])')
        AND status = 'published' AND is_active IS TRUE
      ));
  END IF;
END
$qa_guard$;

-- Scheduled products must use the authenticated publish-due-products HTTP hook
-- (readiness + SEO/launch). This function handles collections and sections only,
-- preserving the existing cron error-audit contract while excluding QA fixtures.
CREATE OR REPLACE FUNCTION public.process_scheduled_store_publishes()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_changed integer := 0;
  v_row_count integer := 0;
  v_err text;
  v_sqlstate text;
BEGIN
  BEGIN
    UPDATE public.store_collections c SET status = 'published'
   WHERE c.status = 'scheduled' AND c.publish_at IS NOT NULL AND c.publish_at <= now()
     AND NOT (btrim(c.slug) ~* '^qa[-_]' OR left(lower(btrim(COALESCE(c.title,''))), 4) = '[qa]');
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_changed := v_changed + v_row_count;

  UPDATE public.store_homepage_sections s SET status = 'published'
   WHERE s.status = 'scheduled' AND s.publish_at IS NOT NULL AND s.publish_at <= now()
     AND NOT (left(lower(btrim(COALESCE(s.title,''))), 4) = '[qa]');
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_changed := v_changed + v_row_count;

    IF v_changed > 0 THEN
      INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
        VALUES (NULL, 'scheduled_publish', 'cron', NULL,
          jsonb_build_object('rows_promoted', v_changed, 'at', now()));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT, v_sqlstate = RETURNED_SQLSTATE;
    INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
      VALUES (NULL, 'scheduled_publish_failed', 'cron', NULL,
        jsonb_build_object('error', v_err, 'sqlstate', v_sqlstate,
          'rows_promoted_before_failure', v_changed, 'at', now()));
  END;
END;
$$;
REVOKE ALL ON FUNCTION public.process_scheduled_store_publishes()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_scheduled_store_publishes() TO service_role;
