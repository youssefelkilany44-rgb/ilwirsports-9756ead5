-- Review proposal only. Agent05 allocates a forward migration after native tests.
-- Pinned baseline: lane 32d766e20c508871114c1cca63f6844662af1a5c,
-- free-reward-core-candidate.sql blob 07b4345796d50f0cdea1b65fabd9a27c108a4c6d.
-- Requires that existing core schema/functions have already been applied.
--
-- Bounded repair: existing issued snapshots become the sole policy-term source
-- for redemption. No new grant table, grant issuance, ledger, order rewrite,
-- percent/expiry extension, or current-policy backfill.
--
-- Existing rows already contain issued_targets, issued_min_margin_bps, percent,
-- currency, issued_at and expires_at; use those exact values. The old response
-- field effective_policy_revision now identifies the issued policy revision.
-- Stored/finalized orders remain byte-for-byte immutable: both existing
-- finalizers return their commerce_quote before calling the assertion helper.
-- Unfinalized previews that bound a later live policy revision must refresh.
--
-- This does not add product/collection selection. Existing grants remain their
-- explicit issued-variant scope. Future collection support must snapshot a
-- resolved, cost-approved target set and provenance; never reconstruct old
-- grants from today's collection membership.
--
-- Keep the existing issue helper and both finalizers unchanged. Policy disabling
-- stops future issuance; it no longer revokes already-issued grants.
-- Explicit grant revocation, if later required, needs its own audited contract.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE FUNCTION public.guard_commerce_free_reward_grant_terms_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.user_id, NEW.source_claim_id, NEW.source_product_id,
      NEW.policy_revision, NEW.issued_targets, NEW.issued_min_margin_bps,
      NEW.percent, NEW.currency, NEW.issued_at, NEW.expires_at)
    IS DISTINCT FROM
    ROW(OLD.id, OLD.user_id, OLD.source_claim_id, OLD.source_product_id,
      OLD.policy_revision, OLD.issued_targets, OLD.issued_min_margin_bps,
      OLD.percent, OLD.currency, OLD.issued_at, OLD.expires_at) THEN
    RAISE EXCEPTION 'FREE_REWARD_ISSUED_TERMS_IMMUTABLE' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_commerce_free_reward_grant_terms_v1()
  FROM PUBLIC, anon, authenticated, service_role;
-- UPDATE-only deliberately preserves the existing auth.users deletion cascade.
CREATE TRIGGER guard_commerce_free_reward_grant_terms_v1
BEFORE UPDATE ON public.commerce_free_reward_grants
FOR EACH ROW EXECUTE FUNCTION public.guard_commerce_free_reward_grant_terms_v1();

CREATE OR REPLACE FUNCTION public.commerce_free_reward_quote_v1(p_user uuid,p_lines jsonb,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE g public.commerce_free_reward_grants%ROWTYPE;
 s text; receipt jsonb; line jsonb; t jsonb; base numeric; total numeric:=0; net numeric; qty int; unit int; cost int; amount bigint:=0;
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

