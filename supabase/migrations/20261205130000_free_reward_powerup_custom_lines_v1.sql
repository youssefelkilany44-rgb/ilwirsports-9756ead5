-- R-v2: reward code valid on ALL paid products (owner decision 2026-12-05).
--
-- Widens the Spec 038 free-reward engine so an issued IFR code applies to
-- power_up products too, and so a cart line with a customer customization
-- (name/number printing, restock_policy blank_only_v1) is no longer refused:
--
--   1) resolve_commerce_free_reward_scope_snapshot_v1: power_up products may
--      be selected as paid reward targets (billing/currency/draft gates stay).
--   2) configure_commerce_free_reward_v1: target validation accepts power_up.
--   3) commerce_free_reward_quote_v1:
--      - line eligibility accepts power_up products (they are intentionally
--        NOT catalog_visible, so the catalog gate becomes
--        catalog_visible OR power_up);
--      - customized lines are eligible when they carry the exact shape the
--        quote builder and both finalizers already enforce (line_key hex64
--        present iff customization present, schema_version 1, config_revision
--        uuid, restock_policy blank_only_v1, physical product only);
--      - line identity is now (variant_id, line_key), so a blank and a
--        customized line of the same variant no longer collide;
--      - gift lines stay refused; all money, target-membership and margin-floor
--        checks are unchanged, and issued grant terms stay immutable.
--
-- CREATE OR REPLACE preserves the existing REVOKE/GRANT posture; the explicit
-- revokes below keep it visible. No new authority is granted to any role.

BEGIN;

CREATE OR REPLACE FUNCTION public.resolve_commerce_free_reward_scope_snapshot_v1(p_source uuid, p_selector jsonb, p_currency text)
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
       OR p.product_kind NOT IN ('physical','digital_download','power_up') OR p.archived_at IS NOT NULL OR p.draft_of IS NOT NULL)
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
      AND p.product_kind IN ('physical','digital_download','power_up')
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


CREATE OR REPLACE FUNCTION public.resolve_commerce_free_reward_scope_v1(p_actor uuid, p_source uuid, p_scope jsonb, p_currency text)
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
          AND p.currency=p_policy->>'currency' AND p.product_kind IN ('physical','digital_download','power_up')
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
 IF (SELECT count(DISTINCT lower(x->>'variant_id')||' '||coalesce(x->>'line_key','')) FROM jsonb_array_elements(p_lines) x)<>jsonb_array_length(p_lines) THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR line ? 'gift_offer_id' OR line->>'currency' IS DISTINCT FROM p_currency OR
    coalesce(line->>'quantity','') !~ '^[0-9]{1,3}$' OR coalesce(line->>'unit_price_cents','') !~ '^[0-9]{1,9}$' OR
    coalesce(line->>'variant_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
    coalesce(line->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
  IF (line ? 'customization') IS DISTINCT FROM (coalesce(line->>'line_key','')<>'') THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
  IF line ? 'customization' THEN
   IF jsonb_typeof(line->'customization') IS DISTINCT FROM 'object'
     OR line->'customization'->>'schema_version' IS DISTINCT FROM '1'
     OR coalesce(line->'customization'->>'config_revision','') !~ '^[a-f0-9-]{36}$'
     OR line->'customization'->>'restock_policy' IS DISTINCT FROM 'blank_only_v1'
     OR coalesce(line->>'line_key','') !~ '^[a-f0-9]{64}$' THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
  END IF;
  qty:=(line->>'quantity')::int; unit:=(line->>'unit_price_cents')::int;
  IF g.issued_scope IS NOT NULL THEN
   SELECT value INTO scope_target FROM jsonb_array_elements(g.issued_scope->'resolved_targets')
     WHERE value->>'variant_id'=lower(line->>'variant_id');
   IF NOT FOUND OR scope_target->>'product_id' IS DISTINCT FROM lower(line->>'product_id') THEN
    RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0);
   END IF;
  END IF;
  SELECT value INTO t FROM jsonb_array_elements(g.issued_targets) WHERE lower(value->>'variant_id')=lower(line->>'variant_id');
  IF NOT FOUND OR qty<1 OR qty>100 OR unit<1 OR NOT EXISTS(SELECT 1 FROM public.product_variants v JOIN public.products p ON p.id=v.product_id WHERE v.id=(line->>'variant_id')::uuid AND p.id=(line->>'product_id')::uuid AND p.billing_model='one_time' AND p.currency=p_currency AND p.product_kind IN ('physical','digital_download','power_up') AND p.is_active AND p.status='published' AND (p.catalog_visible OR p.product_kind='power_up') AND p.archived_at IS NULL AND p.draft_of IS NULL AND (NOT (line ? 'customization') OR p.product_kind='physical') AND coalesce(v.price_cents,p.price_cents)=unit) THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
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
