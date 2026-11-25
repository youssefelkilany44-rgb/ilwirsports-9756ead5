-- OmniCommerce Agent 02 round 2: serialize merchant confirmation keys before receipt lookup.
-- Forward repair after 20261124180000_omnicommerce_merchant_replay_payload.sql.
-- No data changes. Agent 5 owns deployment and target ACL preflight.
BEGIN;
SET lock_timeout = '8s';
SET statement_timeout = '25s';

CREATE OR REPLACE FUNCTION public.mcp_confirm_merch_kit_prices(
  p_actor uuid,
  p_product uuid,
  p_expected jsonb,
  p_prices jsonb,
  p_key text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_product record;
  v_package record;
  v_variant record;
  v_count integer := 0;
  v_variants integer := 0;
  v_expected_variants integer;
  v_audit uuid;
  v_prev record;
  v_codes text[] := ARRAY['signal-jersey', 'match-kit', 'complete-player-system'];
  v_code text;
  v_price integer;
BEGIN
  IF p_actor IS NULL OR NOT (
    public.has_role(p_actor, 'admin'::public.app_role) OR
    public.has_role(p_actor, 'super_admin'::public.app_role) OR
    public.has_role(p_actor, 'store_manager'::public.app_role)
  ) THEN RAISE EXCEPTION 'MERCHANT_STAFF_REQUIRED' USING ERRCODE = '42501'; END IF;
  IF p_key IS NULL OR p_key !~ '^[a-f0-9]{64}$'
     OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_prices) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_expected->'packages') IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_expected->'variants') IS DISTINCT FROM 'object'
  THEN RAISE EXCEPTION 'MERCHANT_INVALID_PAYLOAD' USING ERRCODE = '22023'; END IF;
  IF (SELECT COUNT(*) FROM jsonb_object_keys(p_prices)) <> 3 THEN
    RAISE EXCEPTION 'MERCHANT_EXACTLY_THREE_PRICES_REQUIRED' USING ERRCODE = '22023';
  END IF;
  FOREACH v_code IN ARRAY v_codes LOOP
    IF NOT p_prices ? v_code OR COALESCE(p_prices->>v_code, '') !~ '^[0-9]{1,8}$' THEN
      RAISE EXCEPTION 'MERCHANT_PRICE_MISSING' USING ERRCODE = '22023';
    END IF;
    v_price := (p_prices->>v_code)::integer;
    IF v_price < 100 OR v_price > 10000000 THEN
      RAISE EXCEPTION 'MERCHANT_PRICE_OUT_OF_RANGE' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  -- Same key across merchant operations: lock before reading the receipt.
  -- At READ COMMITTED a waiting caller sees the committed audit in the next
  -- statement. Transaction rollback releases the lock and leaves no receipt.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ilwir_merchant_confirm:' || p_key, 0));

  SELECT id, actor, entity_id, action, before, after INTO v_prev
    FROM public.store_audit_log WHERE idempotency_key = p_key;
  IF FOUND THEN
    IF v_prev.actor = p_actor AND v_prev.entity_id = p_product
       AND v_prev.action = 'mcp.store_manage_kit_prices'
       AND v_prev.before IS NOT DISTINCT FROM p_expected
       AND (v_prev.after->'prices') IS NOT DISTINCT FROM p_prices THEN
      RETURN jsonb_build_object('changed',false,'already_applied',true,'audit_id',v_prev.id);
    END IF;
    RAISE EXCEPTION 'MERCHANT_IDEMPOTENCY_CONFLICT';
  END IF;

  SELECT id, price_cents, is_active, status, requires_package INTO v_product
    FROM public.products WHERE id = p_product FOR UPDATE;
  IF NOT FOUND OR v_product.is_active IS DISTINCT FROM true OR
     v_product.status::text IS DISTINCT FROM 'published' OR
     v_product.requires_package IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'MERCHANT_LIVE_PRODUCT_REQUIRED';
  END IF;
  IF COALESCE(p_expected->>'product_price', '') !~ '^[0-9]+$'
     OR v_product.price_cents IS DISTINCT FROM (p_expected->>'product_price')::integer THEN
    RAISE EXCEPTION 'MERCHANT_STALE_PRODUCT_PRICE';
  END IF;

  FOR v_package IN SELECT id, code, price_cents
      FROM public.product_packages WHERE product_id = p_product ORDER BY code FOR UPDATE
  LOOP
    IF NOT v_package.code = ANY(v_codes) OR
       COALESCE(p_expected->'packages'->>v_package.code, '') !~ '^[0-9]+$' OR
       v_package.price_cents IS DISTINCT FROM (p_expected->'packages'->>v_package.code)::integer
    THEN RAISE EXCEPTION 'MERCHANT_STALE_PACKAGE_PRICE'; END IF;
    v_count := v_count + 1;
  END LOOP;
  IF v_count <> 3 OR (SELECT COUNT(*) FROM jsonb_object_keys(p_expected->'packages')) <> 3 THEN
    RAISE EXCEPTION 'MERCHANT_PACKAGE_SHAPE_CHANGED';
  END IF;

  FOR v_variant IN
    SELECT v.id, v.price_cents, pp.code FROM public.product_variants v
    LEFT JOIN public.product_packages pp ON pp.id = v.package_id AND pp.product_id = p_product
    WHERE v.product_id = p_product ORDER BY v.id FOR UPDATE OF v
  LOOP
    IF v_variant.code IS NULL OR NOT v_variant.code = ANY(v_codes)
       OR COALESCE(p_expected->'variants'->>v_variant.id::text, '') !~ '^[0-9]+$'
       OR v_variant.price_cents IS DISTINCT FROM (p_expected->'variants'->>v_variant.id::text)::integer
    THEN RAISE EXCEPTION 'MERCHANT_STALE_VARIANT_PRICE'; END IF;
    v_variants := v_variants + 1;
  END LOOP;
  SELECT COUNT(*) INTO v_expected_variants FROM jsonb_object_keys(p_expected->'variants');
  IF v_variants <> v_expected_variants OR v_variants < 3 THEN
    RAISE EXCEPTION 'MERCHANT_VARIANT_SHAPE_CHANGED';
  END IF;

  -- All validation and row locks are complete. These updates and the audit share one transaction.
  UPDATE public.product_packages pp
    SET price_cents = (p_prices->>pp.code)::integer
    WHERE pp.product_id = p_product;
  UPDATE public.product_variants v
    SET price_cents = (p_prices->>pp.code)::integer
    FROM public.product_packages pp
    WHERE v.product_id = p_product AND pp.product_id = p_product AND v.package_id = pp.id;
  UPDATE public.products
    SET price_cents = (p_prices->>'signal-jersey')::integer, updated_at = now()
    WHERE id = p_product;

  INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after,idempotency_key)
  VALUES (p_actor,'mcp.store_manage_kit_prices','products',p_product,p_expected,
    jsonb_build_object('prices',p_prices,'updated_variants',v_variants),p_key)
  RETURNING id INTO v_audit;

  RETURN jsonb_build_object('changed',true,'product_id',p_product,
     'updated_variants',v_variants,'new_base_price_cents',(p_prices->>'signal-jersey')::integer,
     'audit_id',v_audit);
END $$;
REVOKE ALL ON FUNCTION public.mcp_confirm_merch_kit_prices(uuid,uuid,jsonb,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_confirm_merch_kit_prices(uuid,uuid,jsonb,jsonb,text) TO service_role;

CREATE OR REPLACE FUNCTION public.mcp_confirm_shipping_rate(
  p_actor uuid, p_expected jsonb, p_region text,
  p_rate_cents integer, p_free_above_cents integer, p_key text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_current jsonb;
  v_audit uuid;
  v_prev record;
  v_updated int;
  v_label text;
  v_after jsonb;
BEGIN
  IF p_actor IS NULL OR NOT (
    public.has_role(p_actor, 'admin'::public.app_role) OR
    public.has_role(p_actor, 'super_admin'::public.app_role) OR
    public.has_role(p_actor, 'store_manager'::public.app_role)
  ) THEN RAISE EXCEPTION 'MERCHANT_STAFF_REQUIRED' USING ERRCODE = '42501'; END IF;
  IF p_key IS NULL OR p_key !~ '^[a-f0-9]{64}$'
    OR jsonb_typeof(p_expected) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_expected) > 50
    OR p_region IS NULL OR p_region NOT IN ('MY','SG','ID','TH','BN','INTL')
    OR p_rate_cents IS NULL OR p_rate_cents < 0 OR p_rate_cents > 50000
    OR (p_free_above_cents IS NOT NULL
      AND (p_free_above_cents < 0 OR p_free_above_cents > 10000000))
  THEN RAISE EXCEPTION 'MERCHANT_INVALID_SHIPPING_INPUT' USING ERRCODE = '22023'; END IF;

  -- Match the kit lock namespace and acquire this before the shipping-wide lock.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ilwir_merchant_confirm:' || p_key, 0));
  -- Serialize writes from this MCP operation, then reject any stale snapshot.
  PERFORM pg_advisory_xact_lock(hashtext('ilwir_shipping_rates_mcp'));
  SELECT id,actor,entity,action,before,after INTO v_prev FROM public.store_audit_log
    WHERE idempotency_key = p_key;
  IF FOUND THEN
    IF v_prev.actor=p_actor AND v_prev.entity='shipping_rates'
       AND v_prev.action='mcp.store_manage_shipping_policy'
       AND v_prev.before IS NOT DISTINCT FROM p_expected
       AND (v_prev.after->'updated_rate') @> jsonb_build_object(
         'region',p_region,'currency','MYR','rate_cents',p_rate_cents,'free_above_cents',p_free_above_cents) THEN
      RETURN jsonb_build_object('changed',false,'already_applied',true,'audit_id',v_prev.id);
    END IF;
    RAISE EXCEPTION 'MERCHANT_IDEMPOTENCY_CONFLICT';
  END IF;

  PERFORM id FROM public.shipping_rates ORDER BY region FOR UPDATE;
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object('id',id,'region',region,'label',label,'currency',currency,
                       'rate_cents',rate_cents,'free_above_cents',free_above_cents)
    ORDER BY region,id), '[]'::jsonb) INTO v_current
    FROM public.shipping_rates;
  IF v_current IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'MERCHANT_STALE_SHIPPING_POLICY';
  END IF;

  v_label := CASE p_region
    WHEN 'MY' THEN 'Malaysia' WHEN 'SG' THEN 'Singapore'
    WHEN 'ID' THEN 'Indonesia' WHEN 'TH' THEN 'Thailand'
    WHEN 'BN' THEN 'Brunei' ELSE 'International' END;
  INSERT INTO public.shipping_rates (region,label,rate_cents,free_above_cents,currency)
  VALUES (p_region,v_label,p_rate_cents,p_free_above_cents,'MYR')
  ON CONFLICT (region) DO UPDATE SET rate_cents=excluded.rate_cents,
    free_above_cents=excluded.free_above_cents,label=excluded.label,
    currency='MYR';
  GET DIAGNOSTICS v_updated=ROW_COUNT;

  SELECT jsonb_build_object('region',region,'label',label,'currency',currency,
             'rate_cents',rate_cents,'free_above_cents',free_above_cents)
  INTO v_after FROM public.shipping_rates WHERE region=p_region;
  INSERT INTO public.store_audit_log(actor,action,entity,before,after,idempotency_key)
  VALUES (p_actor,'mcp.store_manage_shipping_policy','shipping_rates',p_expected,
    jsonb_build_object('updated_rate',v_after),p_key) RETURNING id INTO v_audit;
  RETURN jsonb_build_object('changed',true,'audit_id',v_audit,
       'updated_rate',v_after,'updated_count',v_updated);
END $$;
REVOKE ALL ON FUNCTION public.mcp_confirm_shipping_rate(uuid,jsonb,text,integer,integer,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_confirm_shipping_rate(uuid,jsonb,text,integer,integer,text)
  TO service_role;

RESET lock_timeout;
RESET statement_timeout;
COMMIT;
