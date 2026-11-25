-- R5-10: exact publication state, payment readiness and atomic operation receipt.
-- Agent05 allocates the migration version and coordinates the caller transition.
-- Dependencies: payment-config revision, product-rail snapshot, omni_product_request,
-- mcp_confirm_token_uses, canonical-event-producer (integration 20261124223200),
-- and the existing product/media/asset foreign keys.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '30s';

-- One statement supplies both readiness data and its revision. Keep the existing
-- rail snapshot contract unchanged for payment-preference consumers.
CREATE FUNCTION public.admin_product_publication_snapshot_v1(p_product_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT rail.value || jsonb_build_object(
    'publication_revision', md5(jsonb_build_object(
      'product', jsonb_build_array(p.xmin::text, to_jsonb(p)),
      'variants', variants.versions, 'packages', packages.versions,
      'images', images.versions, 'digital_assets', assets.versions
    )::text),
    'product', to_jsonb(p) || jsonb_build_object(
      'product_variants', variants.rows, 'product_packages', packages.rows,
      'product_images', images.rows, 'product_digital_assets', assets.rows
    )
  )
  FROM public.products p
  CROSS JOIN LATERAL (SELECT public.admin_product_rail_snapshot_v1(p.id) AS value) rail
  CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY v.id), '[]'::jsonb) AS rows,
      coalesce(jsonb_agg(jsonb_build_array(v.xmin::text, to_jsonb(v)) ORDER BY v.id), '[]'::jsonb) AS versions
    FROM public.product_variants v WHERE v.product_id = p.id
  ) variants
  CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(to_jsonb(k) ORDER BY k.id), '[]'::jsonb) AS rows,
      coalesce(jsonb_agg(jsonb_build_array(k.xmin::text, to_jsonb(k)) ORDER BY k.id), '[]'::jsonb) AS versions
    FROM public.product_packages k WHERE k.product_id = p.id
  ) packages
  CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.id), '[]'::jsonb) AS rows,
      coalesce(jsonb_agg(jsonb_build_array(i.xmin::text, to_jsonb(i)) ORDER BY i.id), '[]'::jsonb) AS versions
    FROM public.product_images i WHERE i.product_id = p.id
  ) images
  CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.id), '[]'::jsonb) AS rows,
      coalesce(jsonb_agg(jsonb_build_array(a.xmin::text, to_jsonb(a)) ORDER BY a.id), '[]'::jsonb) AS versions
    FROM public.product_digital_assets a WHERE a.product_id = p.id
  ) assets
  WHERE p.id = p_product_id;
$$;
REVOKE ALL ON FUNCTION public.admin_product_publication_snapshot_v1(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_product_publication_snapshot_v1(uuid) TO service_role;

CREATE FUNCTION public.publish_product_atomic(
  _product_id uuid, _actor uuid, _product_revision text, _configuration_revision text,
  _publication_revision text, _effective jsonb, _operation_key text, _confirmation jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '5s' AS $$
DECLARE
  p public.products%ROWTYPE;
  cfg public.hitpay_settings%ROWTYPE;
  prior public.store_audit_log%ROWTYPE;
  snap jsonb;
  req jsonb;
  result jsonb;
  after_product jsonb;
  after_revision text;
  receipt_id uuid;
  rail text;
  usable boolean := false;
  enabled boolean;
  allowed boolean;
  changed boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'PRODUCT_STAFF_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'read_committed_required';
  END IF;
  IF _actor IS NOT NULL THEN
    -- Prevent an in-flight role revocation from racing the permission decision.
    PERFORM 1 FROM public.user_roles
      WHERE user_id = _actor AND role IN ('admin'::public.app_role, 'super_admin'::public.app_role, 'store_manager'::public.app_role)
      ORDER BY role FOR SHARE NOWAIT;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'PRODUCT_STAFF_REQUIRED' USING ERRCODE = '42501';
    END IF;
    IF NOT coalesce(public.has_role(_actor, 'admin'::public.app_role)
      OR public.has_role(_actor, 'super_admin'::public.app_role)
      OR public.has_role(_actor, 'store_manager'::public.app_role), false) THEN
      RAISE EXCEPTION 'PRODUCT_STAFF_REQUIRED' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF _operation_key IS NULL OR _operation_key !~ '^[a-f0-9]{64}$'
    OR _product_revision IS NULL OR _product_revision !~ '^[a-f0-9]{32}$'
    OR _configuration_revision IS NULL OR _configuration_revision !~ '^[a-f0-9]{32}$'
    OR _publication_revision IS NULL OR _publication_revision !~ '^[a-f0-9]{32}$'
    OR jsonb_typeof(_effective) IS DISTINCT FROM 'object'
    OR _effective - 'hitpay' - 'whatsapp' - 'duitnow' <> '{}'::jsonb THEN
    RAISE EXCEPTION 'invalid_publication_proof';
  END IF;
  FOREACH rail IN ARRAY ARRAY['hitpay', 'whatsapp', 'duitnow'] LOOP
    IF jsonb_typeof(_effective->rail) IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'invalid_publication_proof';
    END IF;
  END LOOP;
  IF _actor IS NOT NULL THEN
    IF jsonb_typeof(_confirmation) IS DISTINCT FROM 'object'
      OR _confirmation - 'nonce' - 'tool' - 'fingerprint' - 'expires_at' <> '{}'::jsonb
      OR coalesce(_confirmation->>'nonce', '') !~ '^[A-Za-z0-9_-]{22}$'
      OR _confirmation->>'tool' IS DISTINCT FROM 'store_publish_product_with_confirmation'
      OR coalesce(_confirmation->>'fingerprint', '') !~ '^[a-f0-9]{64}$'
      OR jsonb_typeof(_confirmation->'expires_at') IS DISTINCT FROM 'number'
      OR coalesce(_confirmation->>'expires_at', '') !~ '^[0-9]{13}$' THEN
      RAISE EXCEPTION 'publication_confirmation_required';
    END IF;
  ELSIF _confirmation IS NOT NULL THEN
    RAISE EXCEPTION 'invalid_publication_proof';
  END IF;
  req := jsonb_build_object('version', 1, 'intent', 'publish_product',
    'product_revision', _product_revision, 'configuration_revision', _configuration_revision,
    'publication_revision', _publication_revision, 'effective', _effective, 'confirmation', _confirmation);
  PERFORM pg_advisory_xact_lock(hashtextextended(_operation_key, 0));
  SELECT * INTO prior FROM public.store_audit_log WHERE idempotency_key = _operation_key;
  IF FOUND THEN
    IF prior.actor IS DISTINCT FROM _actor OR prior.entity_id IS DISTINCT FROM _product_id
      OR prior.entity IS DISTINCT FROM 'products' OR prior.action IS DISTINCT FROM 'store.product_publish'
      OR prior.omni_product_request->'request' IS DISTINCT FROM req THEN
      RAISE EXCEPTION 'operation_key_conflict';
    END IF;
    RETURN jsonb_build_object('ok', true, 'audit_id', prior.id, 'replayed', true,
      'changed', false, 'committed_changed', prior.omni_product_request->'changed',
      'revision', prior.omni_product_request->>'after_revision');
  END IF;
  IF _actor IS NOT NULL AND (_confirmation->>'expires_at')::bigint <= extract(epoch FROM clock_timestamp()) * 1000 THEN
    RAISE EXCEPTION 'confirm_token_expired';
  END IF;

  -- Match configuration/rail writers. NOWAIT avoids cycles with legacy child-first
  -- writers. The parent lock plus nondeferrable FKs fences new child insertions;
  -- child row locks fence updates/deletes to already-existing readiness rows.
  LOCK TABLE public.hitpay_secret_meta IN SHARE MODE NOWAIT;
  LOCK TABLE public.hitpay_settings IN SHARE MODE NOWAIT;
  LOCK TABLE public.product_packages IN SHARE MODE NOWAIT;
  SELECT * INTO p FROM public.products WHERE id = _product_id FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('product_not_found')); END IF;
  PERFORM 1 FROM public.product_variants WHERE product_id = _product_id ORDER BY id FOR SHARE NOWAIT;
  PERFORM 1 FROM public.product_images WHERE product_id = _product_id ORDER BY id FOR SHARE NOWAIT;
  PERFORM 1 FROM public.product_digital_assets WHERE product_id = _product_id ORDER BY id FOR SHARE NOWAIT;
  snap := public.admin_product_publication_snapshot_v1(_product_id);
  IF snap->>'revision' IS DISTINCT FROM _product_revision
    OR snap->>'configuration_revision' IS DISTINCT FROM _configuration_revision
    OR snap->>'publication_revision' IS DISTINCT FROM _publication_revision THEN
    RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('publication_preview_stale'));
  END IF;
  IF p.archived_at IS NOT NULL OR p.status = 'archived' OR p.draft_of IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('archived_or_revision_draft'));
  END IF;
  IF _actor IS NULL AND (p.publish_at IS NULL OR p.publish_at > clock_timestamp()) THEN
    RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('publication_not_due'));
  END IF;
  IF p.billing_model = 'free' AND (p.price_cents IS DISTINCT FROM 0
    OR coalesce((snap->>'paid')::boolean, false)
    OR EXISTS (SELECT 1 FROM public.product_variants v WHERE v.product_id = p.id AND v.price_cents < 0)
    OR EXISTS (SELECT 1 FROM public.product_packages k WHERE k.product_id = p.id AND k.price_cents < 0)) THEN
    RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('free_price_not_zero'));
  END IF;
  IF p.product_kind IS DISTINCT FROM 'external_link' AND p.billing_model IS DISTINCT FROM 'free' THEN
    IF NOT coalesce((snap->>'paid')::boolean, false) THEN
      RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('missing_price'));
    END IF;
    IF (snap->>'boost')::boolean AND p.payment_rails IS DISTINCT FROM '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb THEN
      RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('boost_rail_invalid'));
    END IF;
    SELECT * INTO cfg FROM public.hitpay_settings WHERE id = 1;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('payment_settings_unavailable')); END IF;
    FOREACH rail IN ARRAY ARRAY['hitpay', 'whatsapp', 'duitnow'] LOOP
      enabled := CASE rail WHEN 'hitpay' THEN cfg.hitpay_enabled IS TRUE
        WHEN 'whatsapp' THEN cfg.whatsapp_enabled IS TRUE ELSE cfg.duitnow_enabled IS TRUE END;
      allowed := CASE WHEN cfg.domain_rules->'store'->rail IS NULL THEN true
        ELSE cfg.domain_rules->'store'->rail = 'true'::jsonb END;
      IF (snap->>'boost')::boolean THEN
        allowed := allowed AND rail = 'hitpay' AND (cfg.domain_rules->'boosts'->'hitpay' IS NULL
          OR cfg.domain_rules->'boosts'->'hitpay' = 'true'::jsonb);
      END IF;
      IF p.payment_rails->rail = 'true'::jsonb AND _effective->rail = 'true'::jsonb AND enabled AND allowed THEN usable := true; END IF;
    END LOOP;
    IF NOT usable THEN RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('payment_rail_unavailable')); END IF;
  END IF;
  IF _actor IS NOT NULL THEN
    -- The existing one-use nonce and operation receipt commit or roll back together.
    IF (_confirmation->>'expires_at')::bigint <= extract(epoch FROM clock_timestamp()) * 1000 THEN
      RAISE EXCEPTION 'confirm_token_expired';
    END IF;
    INSERT INTO public.mcp_confirm_token_uses(nonce, actor_id, tool)
      VALUES (_confirmation->>'nonce', _actor, _confirmation->>'tool') ON CONFLICT (nonce) DO NOTHING;
    IF NOT FOUND THEN RAISE EXCEPTION 'confirm_token_used'; END IF;
  END IF;
  changed := NOT (p.is_active IS TRUE AND p.catalog_visible IS TRUE AND p.status IS NOT DISTINCT FROM 'published');
  IF changed THEN
    result := public.publish_product_atomic(_product_id, _actor);
    IF result->'ok' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'publication_result_invalid'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.store_omni_events_v1 e
      WHERE e.aggregate_kind = 'product' AND e.aggregate_id = _product_id
        AND e.event_type = 'product.published'
        AND e.transaction_identity = pg_catalog.pg_current_xact_id()::text
        AND e.payload->'catalog_public' = 'true'::jsonb
    ) THEN RAISE EXCEPTION 'publication_event_missing'; END IF;
  END IF;
  snap := public.admin_product_publication_snapshot_v1(_product_id);
  after_product := snap->'product';
  after_revision := snap->>'publication_revision';
  IF after_product->'is_active' IS DISTINCT FROM 'true'::jsonb
    OR after_product->'catalog_visible' IS DISTINCT FROM 'true'::jsonb
    OR after_product->>'status' IS DISTINCT FROM 'published' THEN RAISE EXCEPTION 'publication_readback_failed'; END IF;
  INSERT INTO public.store_audit_log(actor, action, entity, entity_id, before, after, idempotency_key, omni_product_request)
    VALUES (_actor, 'store.product_publish', 'products', _product_id, to_jsonb(p), after_product, _operation_key,
      jsonb_build_object('request', req, 'after_revision', after_revision, 'changed', changed)) RETURNING id INTO receipt_id;
  RETURN jsonb_build_object('ok', true, 'audit_id', receipt_id, 'replayed', false,
    'changed', changed, 'committed_changed', changed, 'revision', after_revision);
END;
$$;
REVOKE ALL ON FUNCTION public.publish_product_atomic(uuid, uuid, text, text, text, jsonb, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_product_atomic(uuid, uuid, text, text, text, jsonb, text, jsonb) TO service_role;
-- Old callers must use the reviewed authority; the owner can still invoke it from
-- the fenced wrapper without granting an unfenced Data API entry point.
REVOKE ALL ON FUNCTION public.publish_product_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
