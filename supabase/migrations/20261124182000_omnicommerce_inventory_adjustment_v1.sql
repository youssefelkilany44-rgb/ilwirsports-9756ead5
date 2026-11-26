-- Agent 02, Domain 4: audited manual stock correction against the existing
-- stock/reserved authority. No new inventory balance or production data change.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '25s';

CREATE OR REPLACE FUNCTION public.store_inventory_adjustment_snapshot_v1(
  p_actor uuid, p_variant uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v record;
BEGIN
  IF p_actor IS NULL OR NOT coalesce((
    public.has_role(p_actor,'admin'::public.app_role) OR
    public.has_role(p_actor,'super_admin'::public.app_role) OR
    public.has_role(p_actor,'store_manager'::public.app_role)
  ),false) THEN RAISE EXCEPTION 'INVENTORY_FORBIDDEN' USING ERRCODE='42501'; END IF;
  SELECT pv.id, pv.product_id, pv.stock, pv.reserved,
         pv.xmin::text AS version, p.product_kind, p.inventory_policy
  INTO v FROM public.product_variants pv
  JOIN public.products p ON p.id=pv.product_id WHERE pv.id=p_variant;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVENTORY_NOT_FOUND'; END IF;
  IF v.product_kind IS DISTINCT FROM 'physical'
     OR (v.inventory_policy IS NOT NULL AND v.inventory_policy NOT IN ('finite','preorder'))
  THEN RAISE EXCEPTION 'INVENTORY_UNSUPPORTED_KIND'; END IF;
  IF v.stock < 0 OR v.reserved < 0 OR v.stock < v.reserved THEN
    RAISE EXCEPTION 'INVENTORY_RECONCILIATION_REQUIRED';
  END IF;
  RETURN jsonb_build_object('variant_id',v.id,'product_id',v.product_id,
    'stock',v.stock,'reserved',v.reserved,'available',v.stock-v.reserved,'version',v.version);
END $$;

CREATE OR REPLACE FUNCTION public.store_confirm_inventory_adjustment_v1(
  p_actor uuid, p_variant uuid, p_product uuid, p_version text,
  p_expected_stock integer, p_expected_reserved integer, p_new_stock integer,
  p_reason text, p_key text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v record;
  v_product record;
  v_before jsonb;
  v_after jsonb;
  v_prior record;
  v_audit uuid;
BEGIN
  IF p_actor IS NULL OR NOT coalesce((
    public.has_role(p_actor,'admin'::public.app_role) OR
    public.has_role(p_actor,'super_admin'::public.app_role) OR
    public.has_role(p_actor,'store_manager'::public.app_role)
  ),false) THEN RAISE EXCEPTION 'INVENTORY_FORBIDDEN' USING ERRCODE='42501'; END IF;
  IF p_variant IS NULL OR p_product IS NULL OR p_version IS NULL
     OR p_version !~ '^[0-9]{1,10}$'
     OR p_key IS NULL OR p_key !~ '^[a-f0-9]{64}$'
     OR p_expected_stock IS NULL OR p_expected_reserved IS NULL OR p_new_stock IS NULL
     OR p_expected_stock < 0 OR p_expected_reserved < 0
     OR p_expected_stock < p_expected_reserved OR p_new_stock < p_expected_reserved
     OR p_new_stock > 1000000 OR p_new_stock = p_expected_stock
     OR p_reason IS NULL OR p_reason NOT IN ('count_correction','received','damaged','lost','other')
     OR (p_reason='received' AND p_new_stock < p_expected_stock)
     OR (p_reason IN ('damaged','lost') AND p_new_stock > p_expected_stock)
  THEN RAISE EXCEPTION 'INVENTORY_INVALID_ADJUSTMENT' USING ERRCODE='22023'; END IF;

  v_before := jsonb_build_object('product_id',p_product,'version',p_version,
    'stock',p_expected_stock,'reserved',p_expected_reserved);
  v_after := jsonb_build_object('product_id',p_product,'stock',p_new_stock,
    'reserved',p_expected_reserved,'reason',p_reason);
  -- Reuse the merchant key namespace. The receipt and stock update commit together.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ilwir_merchant_confirm:' || p_key, 0));
  SELECT id,actor,action,entity,entity_id,before,after INTO v_prior
    FROM public.store_audit_log WHERE idempotency_key=p_key;
  IF FOUND THEN
    IF v_prior.actor=p_actor AND v_prior.action='store.inventory.adjusted.v1'
       AND v_prior.entity='product_variants' AND v_prior.entity_id=p_variant
       AND v_prior.before IS NOT DISTINCT FROM v_before
       AND v_prior.after IS NOT DISTINCT FROM v_after
    THEN
      RETURN jsonb_build_object('audit_id',v_prior.id,'changed',false,
        'already_applied',true,'variant_id',p_variant,'before',v_before,'after',v_after);
    END IF;
    RAISE EXCEPTION 'INVENTORY_IDEMPOTENCY_CONFLICT';
  END IF;

  -- Product then variant: same parent-first order as the catalog authority.
  SELECT id,product_kind,inventory_policy INTO v_product
    FROM public.products WHERE id=p_product FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVENTORY_NOT_FOUND'; END IF;
  IF v_product.product_kind IS DISTINCT FROM 'physical'
     OR (v_product.inventory_policy IS NOT NULL AND v_product.inventory_policy NOT IN ('finite','preorder'))
  THEN RAISE EXCEPTION 'INVENTORY_UNSUPPORTED_KIND'; END IF;
  SELECT pv.stock,pv.reserved,pv.xmin::text AS version INTO v
    FROM public.product_variants pv WHERE pv.id=p_variant AND pv.product_id=p_product FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVENTORY_NOT_FOUND'; END IF;
  IF v.version IS DISTINCT FROM p_version OR v.stock IS DISTINCT FROM p_expected_stock
     OR v.reserved IS DISTINCT FROM p_expected_reserved
  THEN RAISE EXCEPTION 'INVENTORY_STALE_PREVIEW'; END IF;
  IF p_new_stock < v.reserved THEN RAISE EXCEPTION 'INVENTORY_RESERVED_STOCK'; END IF;

  UPDATE public.product_variants SET stock=p_new_stock
    WHERE id=p_variant AND product_id=p_product;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVENTORY_NOT_FOUND'; END IF;
  INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after,idempotency_key)
    VALUES (p_actor,'store.inventory.adjusted.v1','product_variants',p_variant,v_before,v_after,p_key)
    RETURNING id INTO v_audit;
  RETURN jsonb_build_object('audit_id',v_audit,'changed',true,'already_applied',false,
    'variant_id',p_variant,'before',v_before,'after',v_after);
END $$;

REVOKE ALL ON FUNCTION public.store_inventory_adjustment_snapshot_v1(uuid,uuid)
  FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.store_confirm_inventory_adjustment_v1(uuid,uuid,uuid,text,integer,integer,integer,text,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.store_inventory_adjustment_snapshot_v1(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.store_confirm_inventory_adjustment_v1(uuid,uuid,uuid,text,integer,integer,integer,text,text) TO service_role;
COMMIT;
