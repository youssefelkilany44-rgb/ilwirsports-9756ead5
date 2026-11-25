-- Fixture-only exact Agent02 read authority and its private scope validator.
-- Commit: 30f7ce501af728fe3d6516228b7e190b42878e35.
-- Source: docs/agentic/omnicommerce/free-reward-scope-candidate.sql
-- SHA256: 15f45d101b6f28a898aa97596a468ef09bbd8368e210684a15ad3a9a44717669
-- Requires the issued-terms repair before scope in the production chain:
-- free-reward-issued-terms-candidate.sql SHA256
-- 17d87c27c95291482ad73364ded74ccaecdd85dc73d6e2ae874912d6ac62e6b1.
-- Unchanged core SHA256:
-- 09ac8a23f824a97f0240814f2854a9352e71eced31bb428a5c899463ef8323c0.
-- Function definitions and their ACL statements below are copied byte-for-byte.
-- No configuration, issuance, finalizer, trigger or policy backfill is executed.
-- This is a consumer-contract fixture, not proof of upstream migration rollout.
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
