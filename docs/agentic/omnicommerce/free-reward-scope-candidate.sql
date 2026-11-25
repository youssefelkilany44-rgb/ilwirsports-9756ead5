-- Review proposal only: additive eligible-products/collections scope.
-- Baseline lane: 32d766e20c508871114c1cca63f6844662af1a5c.
-- Requires unchanged free-reward core plus the issued-terms follow-up
-- (SHA256 17d87c27c95291482ad73364ded74ccaecdd85dc73d6e2ae874912d6ac62e6b1).
-- No activation, data backfill, new grant table, new ledger, order rewrite,
-- quote response change, or finalizer replacement.
--
-- Legacy NULL scope stays explicit variant-only. Never infer its historical
-- product/collection provenance. All new scoped approvals freeze resolved
-- variant/product/collection identities; costs stay in existing targets.
-- New grants copy both snapshots, without resolving current membership.
--
-- READ COMMITTED plus SHARE NOWAIT locks fence INSERT/UPDATE/DELETE phantoms
-- across store_collections -> products -> product_variants. Stock/reserved are
-- deliberately excluded from the CAS hash, although their writers briefly
-- conflict with the bounded catalog lock. No writer-trigger convention needed.
-- Exact audit replay precedes catalog comparison. Disabling identical approved
-- terms preserves the snapshot without requiring a new catalog expansion.
--
-- This is a forward-only review candidate. Once scoped grants exist, rollback
-- means disabling future scoped issuance while keeping their immutable terms
-- and redemption enforcement; do not drop the snapshot columns.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regprocedure('public.guard_commerce_free_reward_grant_terms_v1()') IS NULL THEN
    RAISE EXCEPTION 'FREE_REWARD_ISSUED_TERMS_DEPENDENCY_REQUIRED';
  END IF;
END $$;

ALTER TABLE public.commerce_free_reward_policies ADD COLUMN scope jsonb;
ALTER TABLE public.commerce_free_reward_grants ADD COLUMN issued_scope jsonb;

-- Pure structural/cross-column check, with no current catalog reads. NULL is
-- the explicit legacy contract. Canonical arrays avoid order/case ambiguity.
CREATE FUNCTION public.commerce_free_reward_scope_shape_v1(p_scope jsonb, p_targets jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE item jsonb; canonical jsonb; ids jsonb; source_ids jsonb;
BEGIN
  IF p_scope IS NULL THEN RETURN true; END IF;
  IF jsonb_typeof(p_scope) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  IF NOT (p_scope ?& ARRAY['version','product_ids','collection_ids','catalog_revision','resolved_targets'])
     OR (SELECT count(*) FROM jsonb_object_keys(p_scope)) <> 5
     OR jsonb_typeof(p_scope->'version') IS DISTINCT FROM 'number'
     OR p_scope->>'version' IS DISTINCT FROM '1'
     OR jsonb_typeof(p_scope->'catalog_revision') IS DISTINCT FROM 'string'
     OR coalesce(p_scope->>'catalog_revision','') !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
  IF jsonb_typeof(p_scope->'product_ids') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_scope->'collection_ids') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_scope->'resolved_targets') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_targets) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(p_scope->'product_ids') > 50
     OR jsonb_array_length(p_scope->'collection_ids') > 50
     OR jsonb_array_length(p_scope->'product_ids') + jsonb_array_length(p_scope->'collection_ids') = 0
     OR jsonb_array_length(p_scope->'resolved_targets') > 50
     OR jsonb_array_length(p_targets) <> jsonb_array_length(p_scope->'resolved_targets') THEN RETURN false; END IF;

  FOR ids IN SELECT p_scope->'product_ids' UNION ALL SELECT p_scope->'collection_ids' LOOP
    FOR item IN SELECT value FROM jsonb_array_elements(ids) LOOP
      IF jsonb_typeof(item) IS DISTINCT FROM 'string'
         OR coalesce(item#>>'{}','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
    END LOOP;
    SELECT coalesce(jsonb_agg(to_jsonb(id) ORDER BY id),'[]'::jsonb) INTO canonical
      FROM (SELECT DISTINCT (value#>>'{}')::uuid AS id FROM jsonb_array_elements(ids)) x;
    IF ids IS DISTINCT FROM canonical THEN RETURN false; END IF;
  END LOOP;

  FOR item IN SELECT value FROM jsonb_array_elements(p_scope->'resolved_targets') LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
    IF NOT (item ?& ARRAY['variant_id','product_id','collection_id'])
       OR (SELECT count(*) FROM jsonb_object_keys(item)) <> 3
       OR jsonb_typeof(item->'variant_id') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item->'product_id') IS DISTINCT FROM 'string'
       OR coalesce(item->>'variant_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR coalesce(item->>'product_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
    IF jsonb_typeof(item->'collection_id') IS DISTINCT FROM 'null' THEN
      IF jsonb_typeof(item->'collection_id') IS DISTINCT FROM 'string'
         OR coalesce(item->>'collection_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
    END IF;
    IF NOT ((p_scope->'product_ids') ? (item->>'product_id'))
       AND NOT coalesce((p_scope->'collection_ids') ? (item->>'collection_id'),false) THEN RETURN false; END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(value ORDER BY (value->>'variant_id')::uuid),'[]'::jsonb),
         coalesce(jsonb_agg(to_jsonb((value->>'variant_id')::uuid) ORDER BY (value->>'variant_id')::uuid),'[]'::jsonb)
    INTO canonical, source_ids FROM jsonb_array_elements(p_scope->'resolved_targets');
  IF canonical IS DISTINCT FROM p_scope->'resolved_targets'
     OR (SELECT count(DISTINCT value->>'variant_id') FROM jsonb_array_elements(canonical)) <> jsonb_array_length(canonical) THEN RETURN false; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(p_targets) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
    IF NOT (item ?& ARRAY['variant_id','unit_cost_cents'])
       OR (SELECT count(*) FROM jsonb_object_keys(item)) <> 2
       OR jsonb_typeof(item->'variant_id') IS DISTINCT FROM 'string'
       OR coalesce(item->>'variant_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR jsonb_typeof(item->'unit_cost_cents') IS DISTINCT FROM 'number'
       OR coalesce(item->>'unit_cost_cents','') !~ '^[0-9]{1,9}$' THEN RETURN false; END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(value ORDER BY (value->>'variant_id')::uuid),'[]'::jsonb),
         coalesce(jsonb_agg(to_jsonb((value->>'variant_id')::uuid) ORDER BY (value->>'variant_id')::uuid),'[]'::jsonb)
    INTO canonical, ids FROM jsonb_array_elements(p_targets);
  RETURN canonical IS NOT DISTINCT FROM p_targets AND ids IS NOT DISTINCT FROM source_ids;
END $$;
REVOKE ALL ON FUNCTION public.commerce_free_reward_scope_shape_v1(jsonb,jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- New rows/updates are checked immediately. Existing rows are known NULL in the
-- newly added columns; NOT VALID avoids a historical-table scan in this DDL
-- transaction. Validation can be scheduled separately without any backfill.
ALTER TABLE public.commerce_free_reward_policies
  ADD CONSTRAINT commerce_free_reward_policies_scope_v1_check
  CHECK (public.commerce_free_reward_scope_shape_v1(scope,targets)) NOT VALID;
ALTER TABLE public.commerce_free_reward_grants
  ADD CONSTRAINT commerce_free_reward_grants_scope_v1_check
  CHECK (public.commerce_free_reward_scope_shape_v1(issued_scope,issued_targets)) NOT VALID;

CREATE FUNCTION public.assert_commerce_free_reward_admin_v1(p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET lock_timeout = '3s' AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR p_actor IS NULL THEN
    RAISE EXCEPTION 'FREE_REWARD_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  BEGIN
    PERFORM 1 FROM public.user_roles
      WHERE user_id=p_actor AND role IN ('admin'::public.app_role,'super_admin'::public.app_role)
      ORDER BY role FOR SHARE NOWAIT;
    IF NOT FOUND THEN RAISE EXCEPTION 'FREE_REWARD_FORBIDDEN' USING ERRCODE='42501'; END IF;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'FREE_REWARD_ACTOR_BUSY' USING ERRCODE='55P03';
  END;
  IF NOT coalesce(public.has_role(p_actor,'admin') OR public.has_role(p_actor,'super_admin'),false) THEN
    RAISE EXCEPTION 'FREE_REWARD_FORBIDDEN' USING ERRCODE='42501';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.assert_commerce_free_reward_admin_v1(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.resolve_commerce_free_reward_scope_snapshot_v1(p_source uuid, p_selector jsonb, p_currency text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET lock_timeout = '3s' AS $$
DECLARE ids jsonb; item jsonb; product_ids uuid[]; collection_ids uuid[];
  source_row public.products%ROWTYPE; product_rows jsonb; collection_rows jsonb;
  target_rows jsonb; resolved jsonb; selector jsonb; basis jsonb; revision text;
BEGIN
  IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed' THEN
    RAISE EXCEPTION 'FREE_REWARD_SCOPE_ISOLATION_UNSUPPORTED';
  END IF;
  IF p_source IS NULL OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$'
     OR jsonb_typeof(p_selector) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'FREE_REWARD_INVALID_SCOPE';
  END IF;
  IF NOT (p_selector ?& ARRAY['version','product_ids','collection_ids'])
     OR (SELECT count(*) FROM jsonb_object_keys(p_selector))<>3
     OR jsonb_typeof(p_selector->'version') IS DISTINCT FROM 'number'
     OR p_selector->>'version' IS DISTINCT FROM '1'
     OR jsonb_typeof(p_selector->'product_ids') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_selector->'collection_ids') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'FREE_REWARD_INVALID_SCOPE';
  END IF;
  IF jsonb_array_length(p_selector->'product_ids')>50 OR jsonb_array_length(p_selector->'collection_ids')>50
     OR jsonb_array_length(p_selector->'product_ids')+jsonb_array_length(p_selector->'collection_ids')=0 THEN
    RAISE EXCEPTION 'FREE_REWARD_INVALID_SCOPE';
  END IF;
  FOR ids IN SELECT p_selector->'product_ids' UNION ALL SELECT p_selector->'collection_ids' LOOP
    FOR item IN SELECT value FROM jsonb_array_elements(ids) LOOP
      IF jsonb_typeof(item) IS DISTINCT FROM 'string'
         OR coalesce(item#>>'{}','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'FREE_REWARD_INVALID_SCOPE';
      END IF;
    END LOOP;
    IF (SELECT count(DISTINCT lower(value#>>'{}')) FROM jsonb_array_elements(ids))<>jsonb_array_length(ids) THEN
      RAISE EXCEPTION 'FREE_REWARD_INVALID_SCOPE';
    END IF;
  END LOOP;
  SELECT coalesce(array_agg((value#>>'{}')::uuid ORDER BY (value#>>'{}')::uuid),ARRAY[]::uuid[])
    INTO product_ids FROM jsonb_array_elements(p_selector->'product_ids');
  SELECT coalesce(array_agg((value#>>'{}')::uuid ORDER BY (value#>>'{}')::uuid),ARRAY[]::uuid[])
    INTO collection_ids FROM jsonb_array_elements(p_selector->'collection_ids');
  selector:=jsonb_build_object('version',1,'product_ids',to_jsonb(product_ids),'collection_ids',to_jsonb(collection_ids));

  -- Fixed table order; NOWAIT prevents lock-order cycles with existing writers.
  -- These locks cover insert phantoms, membership changes and variant reparenting.
  BEGIN
    LOCK TABLE public.store_collections, public.products, public.product_variants IN SHARE MODE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'FREE_REWARD_SCOPE_CATALOG_BUSY' USING ERRCODE='55P03';
  END;
  SELECT * INTO source_row FROM public.products WHERE id=p_source;
  IF NOT FOUND OR source_row.billing_model IS DISTINCT FROM 'free'
     OR source_row.archived_at IS NOT NULL OR source_row.draft_of IS NOT NULL THEN
    RAISE EXCEPTION 'FREE_REWARD_SOURCE_NOT_FREE';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'slug',c.slug,
      'status',c.status,'draft_of',c.draft_of) ORDER BY c.id),'[]'::jsonb)
    INTO collection_rows FROM public.store_collections c WHERE c.id=ANY(collection_ids);
  IF jsonb_array_length(collection_rows)<>cardinality(collection_ids) THEN
    RAISE EXCEPTION 'FREE_REWARD_SCOPE_COLLECTION_UNAVAILABLE';
  END IF;
  -- Existing collection IDs are authoritative, including their actual status and
  -- draft identity. Do not alias draft_of or invent a published-only selector rule.
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'collection_id',p.collection_id,
      'billing_model',p.billing_model,'currency',p.currency,'product_kind',p.product_kind,
      'archived_at',p.archived_at,'draft_of',p.draft_of,'is_active',p.is_active,
      'status',p.status,'catalog_visible',p.catalog_visible,'price_cents',p.price_cents) ORDER BY p.id),'[]'::jsonb)
    INTO product_rows FROM public.products p WHERE p.id=ANY(product_ids);
  IF jsonb_array_length(product_rows)<>cardinality(product_ids) OR EXISTS(
    SELECT 1 FROM public.products p WHERE p.id=ANY(product_ids) AND
      (p.id=p_source OR p.billing_model IS DISTINCT FROM 'one_time' OR p.currency IS DISTINCT FROM p_currency
       OR p.product_kind NOT IN ('physical','digital_download') OR p.archived_at IS NOT NULL OR p.draft_of IS NOT NULL)
  ) THEN RAISE EXCEPTION 'FREE_REWARD_SCOPE_PRODUCT_UNAVAILABLE'; END IF;

  -- Union semantics, deduplicated by the actual variant PK. Fetch at most 51 to
  -- distinguish a bounded result from overflow; overflow is refused, never cut.
  SELECT coalesce(jsonb_agg(row_data ORDER BY variant_id),'[]'::jsonb) INTO target_rows
  FROM (
    SELECT v.id AS variant_id, jsonb_build_object(
      'variant_id',v.id,'product_id',p.id,'collection_id',p.collection_id,
      'product_title',p.title,'product_status',p.status,'is_active',p.is_active,
      'catalog_visible',p.catalog_visible,'variant_size',v.size,'variant_color',v.color,
      'unit_price_cents',coalesce(v.price_cents,p.price_cents),'currency',p.currency,
      'unit_cost_cents',NULL) AS row_data
    FROM public.products p JOIN public.product_variants v ON v.product_id=p.id
    WHERE (p.id=ANY(product_ids) OR p.collection_id=ANY(collection_ids))
      AND p.id<>p_source AND p.billing_model='one_time' AND p.currency=p_currency
      AND p.product_kind IN ('physical','digital_download')
      AND p.archived_at IS NULL AND p.draft_of IS NULL
      AND coalesce(v.price_cents,p.price_cents)>0
    ORDER BY v.id LIMIT 51
  ) x;
  IF jsonb_array_length(target_rows)>50 THEN RAISE EXCEPTION 'FREE_REWARD_SCOPE_TARGET_LIMIT'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('variant_id',value->'variant_id',
      'product_id',value->'product_id','collection_id',value->'collection_id')
      ORDER BY (value->>'variant_id')::uuid),'[]'::jsonb)
    INTO resolved FROM jsonb_array_elements(target_rows);
  basis:=jsonb_build_object('selector',selector,'currency',p_currency,
    'source',jsonb_build_object('id',source_row.id,'title',source_row.title,
      'billing_model',source_row.billing_model,'archived_at',source_row.archived_at,'draft_of',source_row.draft_of),
    'collections',collection_rows,'selected_products',product_rows,'resolved_targets',target_rows);
  revision:=encode(sha256(convert_to(basis::text,'UTF8')),'hex');
  RETURN jsonb_build_object('scope',selector||jsonb_build_object('catalog_revision',revision,'resolved_targets',resolved),
    'targets',target_rows,'collections',collection_rows,'target_count',jsonb_array_length(target_rows),'target_limit',50);
END $$;
REVOKE ALL ON FUNCTION public.resolve_commerce_free_reward_scope_snapshot_v1(uuid,jsonb,text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.resolve_commerce_free_reward_scope_v1(p_actor uuid, p_source uuid, p_scope jsonb, p_currency text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET lock_timeout = '3s' AS $$
BEGIN
  PERFORM public.assert_commerce_free_reward_admin_v1(p_actor);
  RETURN public.resolve_commerce_free_reward_scope_snapshot_v1(p_source,p_scope,p_currency);
END $$;
REVOKE ALL ON FUNCTION public.resolve_commerce_free_reward_scope_v1(uuid,uuid,jsonb,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_commerce_free_reward_scope_v1(uuid,uuid,jsonb,text) TO service_role;

CREATE OR REPLACE FUNCTION public.configure_commerce_free_reward_v1(
  p_actor uuid,p_source uuid,p_expected uuid,p_policy jsonb,p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET lock_timeout='3s' AS $$
DECLARE old_row public.commerce_free_reward_policies%ROWTYPE;
  new_row public.commerce_free_reward_policies%ROWTYPE; product_row public.products%ROWTYPE;
  a public.store_audit_log%ROWTYPE; req jsonb; k text; target jsonb;
  scope_value jsonb; expected_scope jsonb; old_policy jsonb; disabling boolean:=false;
BEGIN
  PERFORM public.assert_commerce_free_reward_admin_v1(p_actor);
  IF p_source IS NULL OR p_key IS NULL OR p_key !~ '^[a-f0-9]{64}$'
     OR jsonb_typeof(p_policy) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'FREE_REWARD_INVALID_POLICY'; END IF;
  IF NOT (p_policy ?& ARRAY['enabled','percent','expiry_days','currency','min_margin_bps','targets','cost_evidence'])
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_policy) AS keys(key) WHERE key NOT IN
       ('enabled','percent','expiry_days','currency','min_margin_bps','targets','cost_evidence','scope'))
     OR jsonb_typeof(p_policy->'enabled') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_policy->'percent') IS DISTINCT FROM 'number' OR p_policy->>'percent' NOT IN ('5','10')
     OR jsonb_typeof(p_policy->'expiry_days') IS DISTINCT FROM 'number'
     OR coalesce(p_policy->>'expiry_days','') !~ '^[0-9]{1,2}$'
     OR jsonb_typeof(p_policy->'currency') IS DISTINCT FROM 'string'
     OR coalesce(p_policy->>'currency','') !~ '^[A-Z]{3}$'
     OR jsonb_typeof(p_policy->'min_margin_bps') IS DISTINCT FROM 'number'
     OR coalesce(p_policy->>'min_margin_bps','') !~ '^[0-9]{1,5}$'
     OR jsonb_typeof(p_policy->'targets') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_policy->'cost_evidence') IS DISTINCT FROM 'string'
     OR length(p_policy->>'cost_evidence')>250 THEN RAISE EXCEPTION 'FREE_REWARD_INVALID_POLICY'; END IF;
  -- Cast only after type/length validation, so malformed service input remains
  -- a bounded domain refusal instead of depending on Boolean evaluation order.
  IF (p_policy->>'expiry_days')::int NOT BETWEEN 1 AND 90
     OR (p_policy->>'min_margin_bps')::int NOT BETWEEN 0 AND 10000 THEN
    RAISE EXCEPTION 'FREE_REWARD_INVALID_POLICY';
  END IF;
  IF jsonb_array_length(p_policy->'targets')>50 THEN RAISE EXCEPTION 'FREE_REWARD_SCOPE_TARGET_LIMIT'; END IF;
  scope_value:=nullif(p_policy->'scope','null'::jsonb);
  IF (p_policy->>'enabled')::boolean AND
     (jsonb_array_length(p_policy->'targets')=0 OR length(btrim(p_policy->>'cost_evidence'))<8
      OR (p_policy->>'min_margin_bps')::int<=0) THEN RAISE EXCEPTION 'FREE_REWARD_COST_APPROVAL_REQUIRED'; END IF;
  FOR target IN SELECT value FROM jsonb_array_elements(p_policy->'targets') LOOP
    IF jsonb_typeof(target) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'FREE_REWARD_INVALID_TARGET'; END IF;
    IF NOT (target ?& ARRAY['variant_id','unit_cost_cents']) OR (SELECT count(*) FROM jsonb_object_keys(target))<>2
       OR jsonb_typeof(target->'variant_id') IS DISTINCT FROM 'string'
       OR coalesce(target->>'variant_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR jsonb_typeof(target->'unit_cost_cents') IS DISTINCT FROM 'number'
       OR coalesce(target->>'unit_cost_cents','') !~ '^[0-9]{1,9}$' THEN RAISE EXCEPTION 'FREE_REWARD_INVALID_TARGET'; END IF;
  END LOOP;
  IF (SELECT count(DISTINCT lower(value->>'variant_id')) FROM jsonb_array_elements(p_policy->'targets'))<>jsonb_array_length(p_policy->'targets') THEN
    RAISE EXCEPTION 'FREE_REWARD_DUPLICATE_TARGET';
  END IF;
  IF scope_value IS NOT NULL AND public.commerce_free_reward_scope_shape_v1(scope_value,p_policy->'targets') IS NOT TRUE THEN
    RAISE EXCEPTION 'FREE_REWARD_INVALID_SCOPE';
  END IF;
  k:='free-reward-policy:v1:'||p_key;
  -- Keep the original request shape for exact historical idempotency replay.
  req:=jsonb_build_object('source_product_id',p_source,'expected_revision',p_expected,'policy',p_policy);
  BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(k,0));
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'FREE_REWARD_POLICY_BUSY' USING ERRCODE='55P03';
  END;
  SELECT * INTO a FROM public.store_audit_log WHERE idempotency_key=k;
  IF FOUND THEN
    IF a.actor IS DISTINCT FROM p_actor OR a.entity_id IS DISTINCT FROM p_source
       OR a.action IS DISTINCT FROM 'mcp.admin_set_free_product_reward'
       OR a.entity IS DISTINCT FROM 'commerce_free_reward_policies'
       OR a.omni_product_request IS DISTINCT FROM req THEN RAISE EXCEPTION 'FREE_REWARD_IDEMPOTENCY_CONFLICT'; END IF;
    RETURN jsonb_build_object('audit_id',a.id,'policy',a.after,'replayed',true);
  END IF;
  IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed' THEN
    RAISE EXCEPTION 'FREE_REWARD_SCOPE_ISOLATION_UNSUPPORTED';
  END IF;

  -- Read only to classify the safe disable path. Re-lock and compare the policy
  -- revision and exact terms below before making any change.
  SELECT * INTO old_row FROM public.commerce_free_reward_policies WHERE source_product_id=p_source;
  IF FOUND THEN
    old_policy:=jsonb_build_object('enabled',false,'percent',old_row.percent,'expiry_days',old_row.expiry_days,
      'currency',old_row.currency,'min_margin_bps',old_row.min_margin_bps,'targets',old_row.targets,
      'cost_evidence',old_row.cost_evidence,'scope',old_row.scope);
    disabling:=NOT (p_policy->>'enabled')::boolean
      AND (p_policy||jsonb_build_object('scope',scope_value))=old_policy;
  END IF;
  IF NOT disabling THEN
    BEGIN
      LOCK TABLE public.store_collections, public.products, public.product_variants IN SHARE MODE NOWAIT;
    EXCEPTION WHEN lock_not_available THEN
      RAISE EXCEPTION 'FREE_REWARD_SCOPE_CATALOG_BUSY' USING ERRCODE='55P03';
    END;
  END IF;
  BEGIN
    SELECT * INTO product_row FROM public.products WHERE id=p_source FOR UPDATE NOWAIT;
    IF NOT FOUND THEN RAISE EXCEPTION 'FREE_REWARD_SOURCE_NOT_FREE'; END IF;
    SELECT * INTO old_row FROM public.commerce_free_reward_policies WHERE source_product_id=p_source FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'FREE_REWARD_POLICY_BUSY' USING ERRCODE='55P03';
  END;
  IF old_row.revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'FREE_REWARD_STALE_POLICY'; END IF;
  IF old_row.scope IS NOT NULL AND scope_value IS NULL THEN RAISE EXCEPTION 'FREE_REWARD_SCOPE_REQUIRED'; END IF;

  IF disabling THEN
    old_policy:=jsonb_build_object('enabled',false,'percent',old_row.percent,'expiry_days',old_row.expiry_days,
      'currency',old_row.currency,'min_margin_bps',old_row.min_margin_bps,'targets',old_row.targets,
      'cost_evidence',old_row.cost_evidence,'scope',old_row.scope);
    IF old_row.source_product_id IS NULL OR (p_policy||jsonb_build_object('scope',scope_value)) IS DISTINCT FROM old_policy THEN
      RAISE EXCEPTION 'FREE_REWARD_STALE_POLICY';
    END IF;
    -- Source archival, removed collections and newly unknown costs cannot prevent
    -- turning off future issuance of an otherwise identical approved policy.
  ELSE
    IF product_row.billing_model IS DISTINCT FROM 'free'
       OR product_row.archived_at IS NOT NULL OR product_row.draft_of IS NOT NULL THEN
      RAISE EXCEPTION 'FREE_REWARD_SOURCE_NOT_FREE';
    END IF;
    IF scope_value IS NOT NULL THEN
      expected_scope:=public.resolve_commerce_free_reward_scope_snapshot_v1(p_source,
        jsonb_build_object('version',scope_value->'version','product_ids',scope_value->'product_ids',
          'collection_ids',scope_value->'collection_ids'),p_policy->>'currency')->'scope';
      IF expected_scope IS DISTINCT FROM scope_value THEN RAISE EXCEPTION 'FREE_REWARD_SCOPE_STALE'; END IF;
    END IF;
    FOR target IN SELECT value FROM jsonb_array_elements(p_policy->'targets') LOOP
      IF NOT EXISTS(SELECT 1 FROM public.product_variants v JOIN public.products p ON p.id=v.product_id
        WHERE v.id=(target->>'variant_id')::uuid AND p.id<>p_source AND p.billing_model='one_time'
          AND p.currency=p_policy->>'currency' AND p.product_kind IN ('physical','digital_download')
          AND p.archived_at IS NULL AND p.draft_of IS NULL AND coalesce(v.price_cents,p.price_cents)>0) THEN
        RAISE EXCEPTION 'FREE_REWARD_INVALID_TARGET';
      END IF;
    END LOOP;
  END IF;
  INSERT INTO public.commerce_free_reward_policies(source_product_id,enabled,percent,expiry_days,currency,
    min_margin_bps,targets,cost_evidence,updated_by,scope)
  VALUES(p_source,(p_policy->>'enabled')::boolean,(p_policy->>'percent')::int,(p_policy->>'expiry_days')::int,
    p_policy->>'currency',(p_policy->>'min_margin_bps')::int,p_policy->'targets',p_policy->>'cost_evidence',p_actor,scope_value)
  ON CONFLICT(source_product_id) DO UPDATE SET enabled=excluded.enabled,percent=excluded.percent,
    expiry_days=excluded.expiry_days,currency=excluded.currency,min_margin_bps=excluded.min_margin_bps,
    targets=excluded.targets,cost_evidence=excluded.cost_evidence,updated_by=p_actor,scope=excluded.scope,
    revision=gen_random_uuid(),updated_at=clock_timestamp()
  RETURNING * INTO new_row;
  INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after,idempotency_key,omni_product_request)
  VALUES(p_actor,'mcp.admin_set_free_product_reward','commerce_free_reward_policies',p_source,
    CASE WHEN old_row.revision IS NULL THEN NULL ELSE to_jsonb(old_row) END,to_jsonb(new_row),k,req)
  RETURNING * INTO a;
  RETURN jsonb_build_object('audit_id',a.id,'policy',to_jsonb(new_row),'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.configure_commerce_free_reward_v1(uuid,uuid,uuid,jsonb,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.configure_commerce_free_reward_v1(uuid,uuid,uuid,jsonb,text) TO service_role;

CREATE OR REPLACE FUNCTION public.guard_commerce_free_reward_grant_terms_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF ROW(NEW.id,NEW.user_id,NEW.source_claim_id,NEW.source_product_id,NEW.policy_revision,
      NEW.issued_targets,NEW.issued_min_margin_bps,NEW.percent,NEW.currency,NEW.issued_at,NEW.expires_at,NEW.issued_scope)
    IS DISTINCT FROM
    ROW(OLD.id,OLD.user_id,OLD.source_claim_id,OLD.source_product_id,OLD.policy_revision,
      OLD.issued_targets,OLD.issued_min_margin_bps,OLD.percent,OLD.currency,OLD.issued_at,OLD.expires_at,OLD.issued_scope) THEN
    RAISE EXCEPTION 'FREE_REWARD_ISSUED_TERMS_IMMUTABLE' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_commerce_free_reward_grant_terms_v1()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.issue_commerce_free_reward_v1(p_claim uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE f public.free_claims%ROWTYPE; r public.commerce_free_reward_policies%ROWTYPE; ts timestamptz;
BEGIN
 SELECT * INTO f FROM public.free_claims WHERE id=p_claim;
 IF NOT FOUND OR f.user_id IS NULL OR f.email_hash IS NOT NULL THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(f.user_id::text,110006));
 IF EXISTS(SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 WHERE user_id=f.user_id) OR
    EXISTS(SELECT 1 FROM public.commerce_welcome_claims WHERE user_id=f.user_id) OR
    NOT EXISTS(SELECT 1 FROM public.orders WHERE id=f.order_id AND user_id=f.user_id AND status='paid' AND payment_mode='free' AND total_cents=0) THEN RETURN; END IF;
 SELECT * INTO r FROM public.commerce_free_reward_policies WHERE source_product_id=f.product_id AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN; END IF;
 ts:=clock_timestamp();
 INSERT INTO public.commerce_free_reward_grants(user_id,source_claim_id,source_product_id,policy_revision,issued_targets,issued_min_margin_bps,percent,currency,issued_at,expires_at,issued_scope)
 VALUES(f.user_id,f.id,f.product_id,r.revision,r.targets,r.min_margin_bps,r.percent,r.currency,ts,ts+make_interval(days=>r.expiry_days),r.scope) ON CONFLICT(user_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.issue_commerce_free_reward_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;


-- Same customer response and existing finalizer contract. No live collection
-- lookup: only the issued product identity is added to the existing live gates.
CREATE OR REPLACE FUNCTION public.commerce_free_reward_quote_v1(p_user uuid,p_lines jsonb,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE g public.commerce_free_reward_grants%ROWTYPE;
 s text; receipt jsonb; line jsonb; t jsonb; scope_target jsonb; base numeric; total numeric:=0; net numeric; qty int; unit int; cost int; amount bigint:=0;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'FREE_REWARD_FORBIDDEN'; END IF;
 IF p_user IS NULL THEN RETURN jsonb_build_object('status','none','amount_cents',0); END IF;
 SELECT * INTO g FROM public.commerce_free_reward_grants WHERE user_id=p_user;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','none','amount_cents',0); END IF;
 receipt:=jsonb_build_object('grant_id',g.id,'source_product_id',g.source_product_id,'source_claim_id',g.source_claim_id,'percent',g.percent,'code','IFR-'||upper(replace(g.id::text,'-','')),'expires_at',g.expires_at,'policy_revision',g.policy_revision,'effective_policy_revision',g.policy_revision,'currency',g.currency);
 SELECT o.status::text INTO s FROM public.commerce_welcome_claims c JOIN public.orders o ON o.id=c.order_id WHERE c.user_id=p_user;
 IF FOUND THEN RETURN receipt||jsonb_build_object('status',CASE WHEN s IN ('paid','packed','shipped','delivered','refund_requested','refunded') THEN 'redeemed' WHEN s IN ('pending','pending_review') THEN 'reserved' ELSE 'reservation_review' END,'amount_cents',0); END IF;
 IF g.expires_at<=clock_timestamp() THEN RETURN receipt||jsonb_build_object('status','expired','amount_cents',0); END IF;
 IF EXISTS(SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 WHERE user_id=p_user) THEN RETURN receipt||jsonb_build_object('status','not_first_purchase','amount_cents',0); END IF;
 -- Policy enabled/currency/revision apply only to future issuance. The grant's
 -- original policy_revision is the stable terms binding for this RPC contract.
 IF NOT EXISTS(SELECT 1 FROM public.free_claims f JOIN public.orders o ON o.id=f.order_id WHERE f.id=g.source_claim_id AND f.user_id=p_user AND f.product_id=g.source_product_id AND o.user_id=p_user AND o.status IN ('paid','packed','shipped','delivered') AND o.payment_mode='free' AND o.total_cents=0) THEN RETURN receipt||jsonb_build_object('status','source_unavailable','amount_cents',0); END IF;
 IF g.issued_scope IS NOT NULL AND public.commerce_free_reward_scope_shape_v1(g.issued_scope,g.issued_targets) IS NOT TRUE THEN
  RETURN receipt||jsonb_build_object('status','source_unavailable','amount_cents',0);
 END IF;
 IF p_lines IS NULL THEN RETURN receipt||jsonb_build_object('status','available','amount_cents',0); END IF;
 IF p_currency IS DISTINCT FROM g.currency OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
 IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 100 THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
 IF (SELECT count(DISTINCT lower(x->>'variant_id')) FROM jsonb_array_elements(p_lines) x)<>jsonb_array_length(p_lines) THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR line ? 'gift_offer_id' OR line ? 'customization' OR line->>'currency' IS DISTINCT FROM p_currency OR
    coalesce(line->>'quantity','') !~ '^[0-9]{1,3}$' OR coalesce(line->>'unit_price_cents','') !~ '^[0-9]{1,9}$' OR
    coalesce(line->>'variant_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
    coalesce(line->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
  qty:=(line->>'quantity')::int; unit:=(line->>'unit_price_cents')::int;
  IF g.issued_scope IS NOT NULL THEN
   SELECT value INTO scope_target FROM jsonb_array_elements(g.issued_scope->'resolved_targets')
     WHERE value->>'variant_id'=lower(line->>'variant_id');
   IF NOT FOUND OR scope_target->>'product_id' IS DISTINCT FROM lower(line->>'product_id') THEN
    RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0);
   END IF;
  END IF;
  SELECT value INTO t FROM jsonb_array_elements(g.issued_targets) WHERE lower(value->>'variant_id')=lower(line->>'variant_id');
  IF NOT FOUND OR qty<1 OR qty>100 OR unit<1 OR NOT EXISTS(SELECT 1 FROM public.product_variants v JOIN public.products p ON p.id=v.product_id WHERE v.id=(line->>'variant_id')::uuid AND p.id=(line->>'product_id')::uuid AND p.billing_model='one_time' AND p.currency=p_currency AND p.product_kind IN ('physical','digital_download') AND p.is_active AND p.status='published' AND p.catalog_visible AND p.archived_at IS NULL AND p.draft_of IS NULL AND coalesce(v.price_cents,p.price_cents)=unit) THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
  -- Never repair incomplete historical terms with current policy values or turn
  -- an unknown issued cost into SQL NULL arithmetic that bypasses the floor.
  IF jsonb_typeof(t->'unit_cost_cents') IS DISTINCT FROM 'number'
    OR coalesce(t->>'unit_cost_cents','') !~ '^[0-9]{1,9}$' THEN
   RETURN receipt||jsonb_build_object('status','source_unavailable','amount_cents',0);
  END IF;
  -- The cost scope was approved and fixed when this grant was issued. Later
  -- policy edits cannot narrow targets or raise this grant's cost/margin floor.
  cost:=(t->>'unit_cost_cents')::int; base:=qty::numeric*unit; net:=base-ceil(base*g.percent/100);
  -- Per-line conservative rounding; never award if retained gross margin is below approved floor.
  IF net<=0 OR (net-qty::numeric*cost)*10000<net*g.issued_min_margin_bps THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
  total:=total+base;
 END LOOP;
 IF total>2147483647 THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
 amount:=round(total*g.percent/100);
 RETURN receipt||jsonb_build_object('status',CASE WHEN amount>0 THEN 'available' ELSE 'ineligible_cart' END,'amount_cents',amount);
END $$;
REVOKE ALL ON FUNCTION public.commerce_free_reward_quote_v1(uuid,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commerce_free_reward_quote_v1(uuid,jsonb,text) TO service_role;


NOTIFY pgrst, 'reload schema';
COMMIT;

