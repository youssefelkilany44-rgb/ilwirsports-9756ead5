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
  v_products integer := 0;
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

  -- Publish due and draft merchant products only. Keep QA source rows private.
  UPDATE public.products p SET status = 'published'
   WHERE (
     p.status = 'draft'
     OR (p.status = 'scheduled' AND p.publish_at IS NOT NULL AND p.publish_at <= now())
   )
   AND NOT (
     btrim(p.slug) ~* '^qa[-_]'
     OR left(lower(btrim(p.title)), 4) = '[qa]'
     OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])'
   );
  GET DIAGNOSTICS v_products = ROW_COUNT;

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
        AND NOT (btrim(p.slug) ~* '^qa[-_]'
          OR left(lower(btrim(p.title)), 4) = '[qa]'
          OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])')), '[]'::jsonb),
    'variants', COALESCE((SELECT jsonb_agg(v) FROM public.product_variants v
      JOIN public.products p ON p.id = v.product_id
      WHERE p.status = 'published'
        AND NOT (btrim(p.slug) ~* '^qa[-_]'
          OR left(lower(btrim(p.title)), 4) = '[qa]'
          OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])')), '[]'::jsonb),
    'images', COALESCE((SELECT jsonb_agg(i) FROM public.product_images i
      JOIN public.products p ON p.id = i.product_id
      WHERE p.status = 'published'
        AND NOT (btrim(p.slug) ~* '^qa[-_]'
          OR left(lower(btrim(p.title)), 4) = '[qa]'
          OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])')), '[]'::jsonb),
    'collections', COALESCE((SELECT jsonb_agg(c) FROM public.store_collections c WHERE c.status='published'), '[]'::jsonb),
    'sections', COALESCE((SELECT jsonb_agg(s) FROM public.store_homepage_sections s WHERE s.status='published'), '[]'::jsonb),
    'xp_rules', COALESCE((SELECT jsonb_agg(x) FROM public.product_xp_rules x
      JOIN public.products p ON p.id = x.product_id
      WHERE p.status = 'published'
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
        'merchant_products_promoted', v_products,
        'qa_product_drafts_preserved', v_qa_drafts));

  RETURN jsonb_build_object('ok', true, 'version_id', v_version_id,
    'merchant_products_promoted', v_products,
    'qa_product_drafts_preserved', v_qa_drafts);
END;
$$;

-- A caller obtains EXECUTE, but authorization is enforced *inside* the
-- SECURITY DEFINER function against the authenticated JWT principal.
REVOKE ALL ON FUNCTION public.deploy_store_live(text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deploy_store_live(text,text) TO authenticated;

-- Cron is not a bypass for the QA-draft rule. Keep due merchant items moving,
-- but never promote a private QA product/collection/section via background jobs.
CREATE OR REPLACE FUNCTION public.process_scheduled_store_publishes()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_changed integer := 0;
  v_row_count integer := 0;
BEGIN
  UPDATE public.products p SET status = 'published'
   WHERE p.status = 'scheduled' AND p.publish_at IS NOT NULL AND p.publish_at <= now()
     AND NOT (
       btrim(p.slug) ~* '^qa[-_]'
       OR left(lower(btrim(p.title)), 4) = '[qa]'
       OR btrim(p.title) ~* '^qa[[:space:]]+test($|[^[:alnum:]_])'
     );
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_changed := v_changed + v_row_count;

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
END;
$$;
REVOKE ALL ON FUNCTION public.process_scheduled_store_publishes()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_scheduled_store_publishes() TO service_role;
