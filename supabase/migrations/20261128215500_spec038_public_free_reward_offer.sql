-- R129: public, read-only free-claim offer projection. No cost, target identity,
-- code, account state, or admin metadata crosses this boundary.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION public.store_public_free_reward_offer_v1(p_source uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT pg_catalog.jsonb_build_object('percent',r.percent,'expiry_days',r.expiry_days)
 FROM public.commerce_free_reward_policies r
 JOIN public.store_public_products s ON s.id=r.source_product_id
 WHERE s.id=p_source AND s.billing_model='free' AND s.catalog_visible IS TRUE
 AND s.price_cents=0 AND (s.early_access_until IS NULL OR s.early_access_until<=pg_catalog.now())
 AND r.enabled AND r.percent IN (5,10) AND r.expiry_days BETWEEN 1 AND 90
 AND r.min_margin_bps BETWEEN 1 AND 10000 AND length(btrim(r.cost_evidence))>=8
 AND (r.scope IS NULL OR public.commerce_free_reward_scope_shape_v1(r.scope,r.targets) IS TRUE)
 AND EXISTS(
  SELECT 1 FROM pg_catalog.jsonb_array_elements(r.targets) AS t(value)
  JOIN public.store_public_product_variants v ON v.id::text=lower(t.value->>'variant_id')
  JOIN public.store_public_products p ON p.id=v.product_id
  CROSS JOIN LATERAL (SELECT coalesce(v.price_cents,p.price_cents)::numeric AS price,
    CASE WHEN pg_catalog.jsonb_typeof(t.value->'unit_cost_cents')='number' AND
       coalesce(t.value->>'unit_cost_cents','') ~ '^[0-9]{1,9}$'
       THEN (t.value->>'unit_cost_cents')::numeric ELSE NULL END AS cost) q
  CROSS JOIN LATERAL (SELECT q.price-ceil(q.price*r.percent/100) AS net) n
  WHERE p.id<>s.id AND p.billing_model='one_time' AND p.catalog_visible IS TRUE
    AND p.currency=r.currency AND p.product_kind IN ('physical','digital_download')
    AND (p.early_access_until IS NULL OR p.early_access_until<=pg_catalog.now())
    AND (p.product_kind='digital_download' OR v.available>0 OR p.preorder IS TRUE)
    AND q.price>0 AND q.cost IS NOT NULL AND n.net>0
    AND (n.net-q.cost)*10000>=n.net*r.min_margin_bps
    AND (r.scope IS NULL OR EXISTS(SELECT 1 FROM pg_catalog.jsonb_array_elements(r.scope->'resolved_targets') AS t2(value)
     WHERE t2.value->>'variant_id'=v.id::text AND t2.value->>'product_id'=p.id::text))
 );
$$;
REVOKE ALL ON FUNCTION public.store_public_free_reward_offer_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.store_public_free_reward_offer_v1(uuid) TO anon,authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
