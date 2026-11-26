-- Spec038 R5-05: account-bound free-to-paid reward sharing existing welcome ledger.
-- Requires 224100 and welcome-money-integrity follow-up. No seed or enabled policy.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TABLE public.commerce_free_reward_policies (
 source_product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE RESTRICT,
 enabled boolean NOT NULL DEFAULT false,
 percent integer NOT NULL CHECK(percent IN (5,10)),
 expiry_days integer NOT NULL CHECK(expiry_days BETWEEN 1 AND 90),
 currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 min_margin_bps integer NOT NULL CHECK(min_margin_bps BETWEEN 0 AND 10000),
 targets jsonb NOT NULL CHECK(jsonb_typeof(targets)='array' AND jsonb_array_length(targets)<=50),
 cost_evidence text NOT NULL CHECK(length(cost_evidence)<=250),
 revision uuid NOT NULL DEFAULT gen_random_uuid(),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.commerce_free_reward_grants (
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 source_claim_id uuid NOT NULL UNIQUE REFERENCES public.free_claims(id) ON DELETE RESTRICT,
 source_product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
 policy_revision uuid NOT NULL,
 issued_targets jsonb NOT NULL CHECK(jsonb_typeof(issued_targets)='array'),
 issued_min_margin_bps integer NOT NULL CHECK(issued_min_margin_bps BETWEEN 1 AND 10000),
 percent integer NOT NULL CHECK(percent IN (5,10)),
 currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at>issued_at)
);
ALTER TABLE public.commerce_free_reward_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_free_reward_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commerce_free_reward_policies,public.commerce_free_reward_grants FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.commerce_free_reward_policies,public.commerce_free_reward_grants TO service_role;

CREATE FUNCTION public.configure_commerce_free_reward_v1(p_actor uuid,p_source uuid,p_expected uuid,p_policy jsonb,p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE old_row public.commerce_free_reward_policies%ROWTYPE; new_row public.commerce_free_reward_policies%ROWTYPE;
 a public.store_audit_log%ROWTYPE; req jsonb; k text; target jsonb; product_row public.products%ROWTYPE;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_actor IS NULL OR NOT coalesce(public.has_role(p_actor,'admin') OR public.has_role(p_actor,'super_admin'),false) THEN RAISE EXCEPTION 'FREE_REWARD_FORBIDDEN'; END IF;
 IF p_source IS NULL OR p_key IS NULL OR p_key !~ '^[a-f0-9]{64}$' OR jsonb_typeof(p_policy) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'FREE_REWARD_INVALID_POLICY'; END IF;
 IF NOT (p_policy ?& ARRAY['enabled','percent','expiry_days','currency','min_margin_bps','targets','cost_evidence']) OR
   (SELECT count(*) FROM jsonb_object_keys(p_policy))<>7 OR jsonb_typeof(p_policy->'enabled') IS DISTINCT FROM 'boolean' OR
   jsonb_typeof(p_policy->'percent') IS DISTINCT FROM 'number' OR p_policy->>'percent' NOT IN ('5','10') OR
   jsonb_typeof(p_policy->'expiry_days') IS DISTINCT FROM 'number' OR (p_policy->>'expiry_days') !~ '^[0-9]{1,2}$' OR (p_policy->>'expiry_days')::int NOT BETWEEN 1 AND 90 OR
   jsonb_typeof(p_policy->'currency') IS DISTINCT FROM 'string' OR (p_policy->>'currency') !~ '^[A-Z]{3}$' OR
   jsonb_typeof(p_policy->'min_margin_bps') IS DISTINCT FROM 'number' OR (p_policy->>'min_margin_bps') !~ '^[0-9]{1,5}$' OR (p_policy->>'min_margin_bps')::int NOT BETWEEN 0 AND 10000 OR
   jsonb_typeof(p_policy->'targets') IS DISTINCT FROM 'array' OR jsonb_array_length(p_policy->'targets')>50 OR
   jsonb_typeof(p_policy->'cost_evidence') IS DISTINCT FROM 'string' OR length(p_policy->>'cost_evidence')>250 THEN RAISE EXCEPTION 'FREE_REWARD_INVALID_POLICY'; END IF;
 IF (p_policy->>'enabled')::boolean AND (jsonb_array_length(p_policy->'targets')=0 OR length(btrim(p_policy->>'cost_evidence'))<8 OR (p_policy->>'min_margin_bps')::int<=0) THEN RAISE EXCEPTION 'FREE_REWARD_COST_APPROVAL_REQUIRED'; END IF;
 k:='free-reward-policy:v1:'||p_key;
 req:=jsonb_build_object('source_product_id',p_source,'expected_revision',p_expected,'policy',p_policy);
 PERFORM pg_advisory_xact_lock(hashtextextended(k,0));
 SELECT * INTO a FROM public.store_audit_log WHERE idempotency_key=k;
 IF FOUND THEN
  IF a.actor IS DISTINCT FROM p_actor OR a.entity_id IS DISTINCT FROM p_source OR a.action IS DISTINCT FROM 'mcp.admin_set_free_product_reward' OR a.entity IS DISTINCT FROM 'commerce_free_reward_policies' OR a.omni_product_request IS DISTINCT FROM req THEN RAISE EXCEPTION 'FREE_REWARD_IDEMPOTENCY_CONFLICT'; END IF;
  RETURN jsonb_build_object('audit_id',a.id,'policy',a.after,'replayed',true);
 END IF;
 -- All policy writes serialize on the source product; no user/advisory lock is acquired after this row lock.
 SELECT * INTO product_row FROM public.products WHERE id=p_source FOR UPDATE;
 IF NOT FOUND OR product_row.billing_model IS DISTINCT FROM 'free' OR product_row.archived_at IS NOT NULL OR product_row.draft_of IS NOT NULL THEN RAISE EXCEPTION 'FREE_REWARD_SOURCE_NOT_FREE'; END IF;
 SELECT * INTO old_row FROM public.commerce_free_reward_policies WHERE source_product_id=p_source FOR UPDATE;
 IF old_row.revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'FREE_REWARD_STALE_POLICY'; END IF;
 FOR target IN SELECT value FROM jsonb_array_elements(p_policy->'targets') LOOP
  IF jsonb_typeof(target) IS DISTINCT FROM 'object' OR NOT(target ?& ARRAY['variant_id','unit_cost_cents']) OR (SELECT count(*) FROM jsonb_object_keys(target))<>2 OR
   jsonb_typeof(target->'variant_id') IS DISTINCT FROM 'string' OR target->>'variant_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
   jsonb_typeof(target->'unit_cost_cents') IS DISTINCT FROM 'number' OR target->>'unit_cost_cents' !~ '^[0-9]{1,9}$' THEN RAISE EXCEPTION 'FREE_REWARD_INVALID_TARGET'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.product_variants v JOIN public.products p ON p.id=v.product_id WHERE v.id=(target->>'variant_id')::uuid AND p.id<>p_source AND p.billing_model='one_time' AND p.currency=p_policy->>'currency' AND p.product_kind IN ('physical','digital_download') AND p.archived_at IS NULL AND p.draft_of IS NULL AND coalesce(v.price_cents,p.price_cents)>0) THEN RAISE EXCEPTION 'FREE_REWARD_INVALID_TARGET'; END IF;
 END LOOP;
 IF (SELECT count(DISTINCT lower(value->>'variant_id')) FROM jsonb_array_elements(p_policy->'targets'))<>jsonb_array_length(p_policy->'targets') THEN RAISE EXCEPTION 'FREE_REWARD_DUPLICATE_TARGET'; END IF;
 INSERT INTO public.commerce_free_reward_policies(source_product_id,enabled,percent,expiry_days,currency,min_margin_bps,targets,cost_evidence,updated_by)
 VALUES(p_source,(p_policy->>'enabled')::boolean,(p_policy->>'percent')::int,(p_policy->>'expiry_days')::int,p_policy->>'currency',(p_policy->>'min_margin_bps')::int,p_policy->'targets',p_policy->>'cost_evidence',p_actor)
 ON CONFLICT(source_product_id) DO UPDATE SET enabled=excluded.enabled,percent=excluded.percent,expiry_days=excluded.expiry_days,currency=excluded.currency,min_margin_bps=excluded.min_margin_bps,targets=excluded.targets,cost_evidence=excluded.cost_evidence,revision=gen_random_uuid(),updated_by=p_actor,updated_at=clock_timestamp()
 RETURNING * INTO new_row;
 INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after,idempotency_key,omni_product_request)
 VALUES(p_actor,'mcp.admin_set_free_product_reward','commerce_free_reward_policies',p_source,CASE WHEN old_row.revision IS NULL THEN NULL ELSE to_jsonb(old_row) END,to_jsonb(new_row),k,req) RETURNING * INTO a;
 RETURN jsonb_build_object('audit_id',a.id,'policy',to_jsonb(new_row),'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.configure_commerce_free_reward_v1(uuid,uuid,uuid,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.configure_commerce_free_reward_v1(uuid,uuid,uuid,jsonb,text) TO service_role;

-- Private issuance authority. Only the existing free-claim transaction calls it;
-- no public/service grant endpoint, no backfill, no guest/email-only grant.
CREATE FUNCTION public.issue_commerce_free_reward_v1(p_claim uuid) RETURNS void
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
 INSERT INTO public.commerce_free_reward_grants(user_id,source_claim_id,source_product_id,policy_revision,issued_targets,issued_min_margin_bps,percent,currency,issued_at,expires_at)
 VALUES(f.user_id,f.id,f.product_id,r.revision,r.targets,r.min_margin_bps,r.percent,r.currency,ts,ts+make_interval(days=>r.expiry_days)) ON CONFLICT(user_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.issue_commerce_free_reward_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Service-only account read and amount verification. No cost, other account or
-- provider data leaves this RPC. Existing welcome ledger is the only consumption authority.
CREATE FUNCTION public.commerce_free_reward_quote_v1(p_user uuid,p_lines jsonb,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE g public.commerce_free_reward_grants%ROWTYPE; r public.commerce_free_reward_policies%ROWTYPE;
 s text; receipt jsonb; line jsonb; t jsonb; issued_t jsonb; base numeric; total numeric:=0; net numeric; qty int; unit int; cost int; amount bigint:=0;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'FREE_REWARD_FORBIDDEN'; END IF;
 IF p_user IS NULL THEN RETURN jsonb_build_object('status','none','amount_cents',0); END IF;
 SELECT * INTO g FROM public.commerce_free_reward_grants WHERE user_id=p_user;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','none','amount_cents',0); END IF;
 receipt:=jsonb_build_object('grant_id',g.id,'source_product_id',g.source_product_id,'source_claim_id',g.source_claim_id,'percent',g.percent,'code','IFR-'||upper(replace(g.id::text,'-','')),'expires_at',g.expires_at,'policy_revision',g.policy_revision,'effective_policy_revision',NULL,'currency',g.currency);
 SELECT o.status::text INTO s FROM public.commerce_welcome_claims c JOIN public.orders o ON o.id=c.order_id WHERE c.user_id=p_user;
 IF FOUND THEN RETURN receipt||jsonb_build_object('status',CASE WHEN s IN ('paid','packed','shipped','delivered','refund_requested','refunded') THEN 'redeemed' WHEN s IN ('pending','pending_review') THEN 'reserved' ELSE 'reservation_review' END,'amount_cents',0); END IF;
 IF g.expires_at<=clock_timestamp() THEN RETURN receipt||jsonb_build_object('status','expired','amount_cents',0); END IF;
 IF EXISTS(SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 WHERE user_id=p_user) THEN RETURN receipt||jsonb_build_object('status','not_first_purchase','amount_cents',0); END IF;
 SELECT * INTO r FROM public.commerce_free_reward_policies WHERE source_product_id=g.source_product_id AND enabled AND currency=g.currency FOR SHARE;
 IF NOT FOUND THEN RETURN receipt||jsonb_build_object('status','policy_changed','amount_cents',0); END IF;
 receipt:=receipt||jsonb_build_object('effective_policy_revision',r.revision);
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
  SELECT value INTO t FROM jsonb_array_elements(r.targets) WHERE lower(value->>'variant_id')=lower(line->>'variant_id');
  IF NOT FOUND OR qty<1 OR qty>100 OR unit<1 OR NOT EXISTS(SELECT 1 FROM public.product_variants v JOIN public.products p ON p.id=v.product_id WHERE v.id=(line->>'variant_id')::uuid AND p.id=(line->>'product_id')::uuid AND p.billing_model='one_time' AND p.currency=p_currency AND p.product_kind IN ('physical','digital_download') AND p.is_active AND p.status='published' AND p.catalog_visible AND p.archived_at IS NULL AND p.draft_of IS NULL AND coalesce(v.price_cents,p.price_cents)=unit) THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
  SELECT value INTO issued_t FROM jsonb_array_elements(g.issued_targets) WHERE lower(value->>'variant_id')=lower(line->>'variant_id');
  IF NOT FOUND THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
  -- Honor issued terms, but never expand scope or use stale lower costs.
  cost:=greatest((t->>'unit_cost_cents')::int,(issued_t->>'unit_cost_cents')::int); base:=qty::numeric*unit; net:=base-ceil(base*g.percent/100);
  -- Per-line conservative rounding; never award if retained gross margin is below approved floor.
  IF net<=0 OR (net-qty::numeric*cost)*10000<net*greatest(r.min_margin_bps,g.issued_min_margin_bps) THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
  total:=total+base;
 END LOOP;
 IF total>2147483647 THEN RETURN receipt||jsonb_build_object('status','ineligible_cart','amount_cents',0); END IF;
 amount:=round(total*g.percent/100);
 RETURN receipt||jsonb_build_object('status',CASE WHEN amount>0 THEN 'available' ELSE 'ineligible_cart' END,'amount_cents',amount);
END $$;
REVOKE ALL ON FUNCTION public.commerce_free_reward_quote_v1(uuid,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commerce_free_reward_quote_v1(uuid,jsonb,text) TO service_role;

-- Called only by both existing finalizers after the shared user lock and before
-- existing commerce_welcome_claims insertion. Prevents any new legacy welcome
-- use for a grant holder, including a stale preview or changed policy.
CREATE FUNCTION public.assert_commerce_free_reward_v1(p_user uuid,p_quote jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE d jsonb; q jsonb; v_subtotal numeric;
BEGIN
 IF jsonb_typeof(p_quote) IS DISTINCT FROM 'object' OR jsonb_typeof(p_quote->'order_discounts') IS DISTINCT FROM 'array' OR jsonb_typeof(p_quote->'product_discounts') IS DISTINCT FROM 'array' OR jsonb_typeof(p_quote->'shipping_discounts') IS DISTINCT FROM 'array' OR jsonb_typeof(p_quote->'lines') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE'; END IF;
 IF jsonb_array_length(p_quote->'order_discounts')>1 THEN RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE'; END IF;
 SELECT value INTO d FROM jsonb_array_elements(p_quote->'order_discounts') WHERE value->>'source'='welcome';
 IF NOT FOUND THEN
  IF p_quote ? 'free_reward' THEN RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE'; END IF;
  RETURN;
 END IF;
 -- The existing finalizer validates actual order lines and complete money equations
 -- before invoking this function. For a new reward, fence target rows in the
 -- same parent-before-variant order as catalog writes; stock reservation follows.
 IF p_quote ? 'free_reward' THEN
  PERFORM 1 FROM public.products p WHERE p.id IN (SELECT (x->>'product_id')::uuid FROM jsonb_array_elements(p_quote->'lines') x) ORDER BY p.id FOR SHARE;
  PERFORM 1 FROM public.product_variants v WHERE v.id IN (SELECT (x->>'variant_id')::uuid FROM jsonb_array_elements(p_quote->'lines') x) ORDER BY v.id FOR UPDATE;
 END IF;
 q:=public.commerce_free_reward_quote_v1(p_user,p_quote->'lines',p_quote->>'currency');
 IF q->>'status'='none' THEN
  IF d->>'rule_id' IS DISTINCT FROM 'welcome:first-purchase' OR p_quote ? 'free_reward' THEN RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE'; END IF;
  RETURN;
 END IF;
 IF q->>'status' IS DISTINCT FROM 'available' OR d->>'rule_id' IS DISTINCT FROM 'welcome:free-claim:'||(q->>'grant_id') OR
    d->>'amount_cents' IS DISTINCT FROM q->>'amount_cents' OR (q->>'amount_cents')::bigint<=0 OR
    p_quote->'free_reward'->>'grant_id' IS DISTINCT FROM q->>'grant_id' OR p_quote->'free_reward'->>'policy_revision' IS DISTINCT FROM q->>'policy_revision' OR
    p_quote->'free_reward'->>'effective_policy_revision' IS DISTINCT FROM q->>'effective_policy_revision' OR
    p_quote->'free_reward'->>'code' IS DISTINCT FROM q->>'code' OR
    p_quote->'free_reward'->>'percent' IS DISTINCT FROM q->>'percent' OR jsonb_array_length(p_quote->'product_discounts')<>0 OR
    EXISTS(SELECT 1 FROM jsonb_array_elements(p_quote->'shipping_discounts') v WHERE v->>'source' IS DISTINCT FROM 'threshold') OR p_quote->'promotion' IS NOT NULL OR
    p_quote->'membership_snapshot'->>'tier'='elite' OR jsonb_array_length(p_quote->'shipping_discounts')>1 THEN
  RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE';
 END IF;
 SELECT sum((x->>'unit_price_cents')::numeric*(x->>'quantity')::numeric) INTO v_subtotal FROM jsonb_array_elements(p_quote->'lines') x;
 IF (p_quote->>'base_subtotal_cents')::numeric IS DISTINCT FROM v_subtotal OR
    (p_quote->>'eligible_order_subtotal_cents')::numeric IS DISTINCT FROM v_subtotal OR
    (p_quote->>'merchandise_total_cents')::numeric IS DISTINCT FROM v_subtotal-(q->>'amount_cents')::numeric OR
    EXISTS(SELECT 1 FROM jsonb_array_elements(p_quote->'lines') x WHERE (x->>'product_discount_cents')::numeric IS DISTINCT FROM 0) OR
    (p_quote->>'grand_total_cents')::numeric IS DISTINCT FROM v_subtotal-(q->>'amount_cents')::numeric+(p_quote->>'payable_shipping_cents')::numeric+(p_quote->>'tax_cents')::numeric THEN
  RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE';
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.assert_commerce_free_reward_v1(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.claim_free_product(
  _product_id uuid,
  _variant_id uuid,
  _email text,
  _shipping jsonb,
  _idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _email_norm text;
  _email_hash text;
  _product public.products%ROWTYPE;
  _variant public.product_variants%ROWTYPE;
  _unit bigint;
  _limit int;
  _used int;
  _stock_managed boolean;
  _existing_order uuid;
  _existing_claim public.free_claims%ROWTYPE;
  _restriction text;
  _required_rank integer;
  _actual_rank integer;
  _tier_name text;
  _claim_id uuid;
  _order_id uuid;
  _entitlement_ids jsonb;
  _guest_token uuid;
BEGIN
  IF _idempotency_key IS NULL OR btrim(_idempotency_key) = '' THEN
    RAISE EXCEPTION 'FREE_CLAIM_IDEMPOTENCY_REQUIRED';
  END IF;

  -- Serialize retries of the SAME key inside the transaction, so a concurrent
  -- duplicate can never create a second order (the UNIQUE constraint is the backstop).
  PERFORM pg_advisory_xact_lock(hashtextextended('free_claim:' || _idempotency_key, 15030));

  -- Idempotency FIRST: a repeat returns the FIRST result, never a new order.
  SELECT fc.* INTO _existing_claim
    FROM public.free_claims fc
   WHERE fc.idempotency_key = _idempotency_key;
  IF FOUND THEN
    -- A retry recovers an already completed claim, including after expiry. It
    -- must belong to the same holder and line before exposing a receipt token.
    IF _existing_claim.product_id IS DISTINCT FROM _product_id
       OR _existing_claim.variant_id IS DISTINCT FROM _variant_id THEN
      RAISE EXCEPTION 'FREE_CLAIM_IDEMPOTENCY_CONFLICT';
    END IF;
    IF _uid IS NOT NULL THEN
      IF _existing_claim.user_id IS DISTINCT FROM _uid OR _existing_claim.email_hash IS NOT NULL THEN
        RAISE EXCEPTION 'FREE_CLAIM_IDEMPOTENCY_CONFLICT';
      END IF;
    ELSE
      _email_norm := lower(btrim(COALESCE(_email, '')));
      IF _email_norm = '' OR _existing_claim.user_id IS NOT NULL OR
         _existing_claim.email_hash IS DISTINCT FROM encode(sha256(convert_to(_email_norm, 'UTF8')), 'hex') THEN
        RAISE EXCEPTION 'FREE_CLAIM_IDEMPOTENCY_CONFLICT';
      END IF;
    END IF;
    _existing_order := _existing_claim.order_id;
    -- Phase C (C5): a guest replay gets its receipt token back too.
    SELECT o.guest_token INTO _guest_token FROM public.orders o
     WHERE o.id = _existing_order AND o.user_id IS NULL;
    RETURN jsonb_build_object(
      'order_id', _existing_order,
      'guest_token', _guest_token,
      'entitlement_ids', COALESCE(
        (SELECT jsonb_agg(pe.id) FROM public.product_entitlements pe
          WHERE pe.order_id = _existing_order), '[]'::jsonb));
  END IF;

  -- The holder lock/count sequence relies on a fresh statement snapshot after
  -- waiting. Existing idempotent replays above perform no new claim and remain
  -- recoverable at any isolation level.
  IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed' THEN
    RAISE EXCEPTION 'FREE_CLAIM_ISOLATION_UNSUPPORTED';
  END IF;

  -- Shared benefit lock precedes product/variant locks, avoiding checkout inversion.
  IF _uid IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended(_uid::text,110006)); END IF;
  -- Product must exist, be purchasable/published, and be a free product.
  SELECT * INTO _product FROM public.products p WHERE p.id = _product_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  -- Legacy NULL or missing metadata means no restriction. A malformed
  -- explicit value cannot be silently treated as an unrestricted product.
  IF _product.metadata IS NOT NULL AND jsonb_typeof(_product.metadata) NOT IN ('object', 'null') THEN
    RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE';
  END IF;
  IF jsonb_typeof(_product.metadata) = 'object' AND _product.metadata ? 'tier_restriction' THEN
    IF jsonb_typeof(_product.metadata->'tier_restriction') IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE';
    END IF;
    _restriction := _product.metadata->>'tier_restriction';
  ELSE
    _restriction := 'none';
  END IF;
  _required_rank := CASE _restriction
    WHEN 'none' THEN 0 WHEN 'plus_only' THEN 1 WHEN 'pro_only' THEN 2 WHEN 'elite_only' THEN 3
    ELSE -1 END;
  IF _required_rank < 0 THEN RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE'; END IF;
  IF _required_rank > 0 THEN
    IF _uid IS NULL THEN RAISE EXCEPTION 'FREE_CLAIM_MEMBERSHIP_REQUIRED'; END IF;
    BEGIN
      -- The existing resolver is authoritative for status, expiry and tier.
      _tier_name := COALESCE(public.get_active_membership_tier(_uid)::text, 'free');
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE';
    END;
    _actual_rank := CASE _tier_name
      WHEN 'free' THEN 0 WHEN 'plus' THEN 1 WHEN 'pro' THEN 2 WHEN 'elite' THEN 3
      ELSE -1 END;
    IF _actual_rank < 0 THEN RAISE EXCEPTION 'FREE_CLAIM_RESTRICTION_UNAVAILABLE'; END IF;
    IF _actual_rank < _required_rank THEN RAISE EXCEPTION 'FREE_CLAIM_MEMBERSHIP_REQUIRED'; END IF;
  END IF;
  IF _product.is_active IS NOT TRUE
     OR _product.status IS DISTINCT FROM 'published'
     OR _product.catalog_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'PRODUCT_UNAVAILABLE';
  END IF;
  IF _product.billing_model IS DISTINCT FROM 'free' THEN
    RAISE EXCEPTION 'FREE_CLAIM_NOT_FREE';
  END IF;

  SELECT * INTO _variant
    FROM public.product_variants v
   WHERE v.id = _variant_id AND v.product_id = _product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;

  -- SERVER-side recompute from stored prices. Never trust a client amount.
  _unit := COALESCE(_variant.price_cents, _product.price_cents);
  IF _unit IS NULL OR _unit <> 0 THEN
    RAISE EXCEPTION 'FREE_CLAIM_NOT_FREE';
  END IF;
  -- total = unit_price * 1 + shipping(0) = 0.

  -- Holder identity: authenticated â†’ user_id; guest â†’ email_hash only.
  IF _uid IS NOT NULL THEN
    _email_hash := NULL;
  ELSE
    _email_norm := lower(btrim(COALESCE(_email, '')));
    IF _email_norm = '' THEN RAISE EXCEPTION 'FREE_CLAIM_EMAIL_REQUIRED'; END IF;
    _email_hash := encode(sha256(convert_to(_email_norm, 'UTF8')), 'hex');
  END IF;

  -- Different idempotency keys for the same holder/product must serialize
  -- before counting claims. The two-int key space is separate from the
  -- bigint idempotency lock above; no raw guest email is used as a lock key.
  PERFORM pg_advisory_xact_lock(
    hashtext('free_claim_product:' || _product_id::text),
    hashtext(CASE WHEN _uid IS NOT NULL THEN 'user:' || _uid::text ELSE 'email:' || _email_hash END)
  );

  -- Per-user / per-email limit (products.free_claim_limit, default 1).
  _limit := COALESCE(_product.free_claim_limit, 1);
  IF _uid IS NOT NULL THEN
    SELECT count(*) INTO _used FROM public.free_claims fc
     WHERE fc.product_id = _product_id AND fc.user_id = _uid;
  ELSE
    SELECT count(*) INTO _used FROM public.free_claims fc
     WHERE fc.product_id = _product_id AND fc.user_id IS NULL AND fc.email_hash = _email_hash;
  END IF;
  IF _used >= _limit THEN RAISE EXCEPTION 'FREE_CLAIM_LIMIT'; END IF;

  -- Atomic stock decrement â€” SAME availability predicate as reserve_order_stock.
  _stock_managed := (_product.product_kind = 'physical' AND NOT COALESCE(_product.preorder, false));
  IF _stock_managed THEN
    UPDATE public.product_variants
       SET stock = stock - 1
     WHERE id = _variant_id AND (stock - reserved) >= 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'OUT_OF_STOCK'; END IF;
  END IF;

  -- Spec 019 T105 (b): a power_up boost belongs to a signed-in user. A guest
  -- claim is refused here, at claim time, with a field-named error â€” never a
  -- silent no-op (activate_xp_boosts_for_order returns early for a NULL user).
  IF _uid IS NULL AND _product.product_kind = 'power_up' THEN
    RAISE EXCEPTION 'POWER_UP_REQUIRES_ACCOUNT';
  END IF;

  -- Order already `paid`, `payment_mode='free'`. The T020 grant trigger fires on
  -- UPDATE only, so the entitlement is granted explicitly below.
  INSERT INTO public.orders
    (user_id, status, currency, payment_mode, subtotal_cents, shipping_cents, total_cents,
     shipping_name, shipping_phone, shipping_address, shipping_city, shipping_postcode,
     shipping_country, guest_email, guest_token, guest_expires_at)
  VALUES
    (_uid, 'paid', COALESCE(_product.currency, 'MYR'), 'free', 0, 0, 0,
     NULLIF(btrim(COALESCE(_shipping->>'name', '')), ''),
     NULLIF(btrim(COALESCE(_shipping->>'phone', '')), ''),
     NULLIF(btrim(COALESCE(_shipping->>'address', '')), ''),
     NULLIF(btrim(COALESCE(_shipping->>'city', '')), ''),
     NULLIF(btrim(COALESCE(_shipping->>'postcode', '')), ''),
     COALESCE(NULLIF(btrim(COALESCE(_shipping->>'country', '')), ''), 'MY'),
     CASE WHEN _uid IS NULL THEN _email_norm ELSE NULL END,
     -- Phase C (C5): a guest claim carries the same unguessable receipt token a
     -- guest paid order does (30 days, commerce-order.server.ts convention), so
     -- the guest download route (orders.guest_token) can serve a free PDF.
     CASE WHEN _uid IS NULL THEN gen_random_uuid() ELSE NULL END,
     CASE WHEN _uid IS NULL THEN now() + interval '30 days' ELSE NULL END)
  RETURNING id, guest_token INTO _order_id, _guest_token;

  INSERT INTO public.order_items
    (order_id, variant_id, product_title, variant_label, unit_price_cents, quantity,
     line_key, customer_input_snapshot)
  VALUES
    (_order_id, _variant_id, _product.title,
     NULLIF(concat_ws(' / ', _variant.size, _variant.color), ''),
     0, 1, '', NULL);

  -- Spec 019 T105 (a): the order was inserted already `paid`, so the
  -- orders_activate_xp_boosts AFTER UPDATE OF status trigger does not fire.
  -- Activate boosts explicitly, exactly as the entitlement grant is called below.
  PERFORM public.activate_xp_boosts_for_order(_order_id);

  INSERT INTO public.free_claims
    (product_id, variant_id, user_id, email_hash, idempotency_key, order_id)
  VALUES
    (_product_id, _variant_id, _uid, _email_hash, _idempotency_key, _order_id)
  RETURNING id INTO _claim_id;

  -- Digital line â†’ entitlement via the T020 function (documented contract).
  PERFORM public.grant_product_entitlements_for_order(_order_id);
  PERFORM public.issue_commerce_free_reward_v1(_claim_id);

  SELECT COALESCE(jsonb_agg(pe.id), '[]'::jsonb) INTO _entitlement_ids
    FROM public.product_entitlements pe
   WHERE pe.order_id = _order_id;

  RETURN jsonb_build_object('order_id', _order_id, 'entitlement_ids', _entitlement_ids,
                            'guest_token', _guest_token);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_free_product(uuid, uuid, text, jsonb, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_free_product(uuid, uuid, text, jsonb, text)
  TO authenticated, service_role;


CREATE OR REPLACE FUNCTION public.finalize_commerce_quote(_order_id uuid, _quote jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _order public.orders%ROWTYPE;
  _subtotal bigint;
  _eligible bigint;
  _product_discount bigint;
  _order_discount bigint;
  _shipping bigint;
  _shipping_discount bigint;
  _tax bigint;
  _total bigint;
  _promo_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'COMMERCE_QUOTE_SERVER_ONLY'; END IF;
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF _order.commerce_quote IS NOT NULL THEN
    IF _order.commerce_quote <> _quote THEN RAISE EXCEPTION 'COMMERCE_QUOTE_IMMUTABLE'; END IF;
    RETURN _order.commerce_quote;
  END IF;
  IF _order.status <> 'pending' OR _order.reservation_released OR _order.reservation_expires_at IS NOT NULL THEN
    RAISE EXCEPTION 'COMMERCE_ORDER_NOT_PAYABLE';
  END IF;
  IF _quote->>'quote_version' IS DISTINCT FROM '2026-09-06.1' OR
     COALESCE(_quote->>'quote_hash', '') !~ '^[a-f0-9]{64}$' OR
     jsonb_typeof(_quote->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(_quote->'lines') = 0 OR
     jsonb_typeof(_quote->'order_discounts') IS DISTINCT FROM 'array' OR jsonb_array_length(_quote->'order_discounts') > 1 OR
     jsonb_typeof(_quote->'product_discounts') IS DISTINCT FROM 'array' OR
     jsonb_typeof(_quote->'shipping_discounts') IS DISTINCT FROM 'array' OR
     _quote->>'currency' IS DISTINCT FROM _order.currency THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_INVALID';
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
      GROUP BY line->>'variant_id' HAVING COUNT(*) > 1) OR
     EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
      WHERE COALESCE((line->>'quantity')::int, 0) NOT BETWEEN 1 AND 100 OR
      COALESCE((line->>'unit_price_cents')::bigint, -1) < 0 OR
      COALESCE(line->>'inventory_policy', '') NOT IN ('stock', 'preorder', 'digital') OR
      (line->>'base_line_cents')::bigint IS DISTINCT FROM (line->>'quantity')::bigint * (line->>'unit_price_cents')::bigint OR
      COALESCE((line->>'product_discount_cents')::bigint, -1) < 0 OR
      COALESCE((line->>'eligible_line_cents')::bigint, -1) < 0 OR
      (line->>'eligible_line_cents')::bigint IS DISTINCT FROM (line->>'base_line_cents')::bigint - (line->>'product_discount_cents')::bigint OR
      line->>'inventory_policy' IS DISTINCT FROM CASE
        WHEN line->>'product_kind'='power_up' THEN 'digital'
        WHEN line->>'product_kind'='physical' AND (line->>'preorder')::boolean THEN 'preorder'
        WHEN line->>'product_kind'='physical' AND NOT (line->>'preorder')::boolean THEN 'stock'
        ELSE NULL END) OR
     EXISTS (SELECT 1 FROM jsonb_array_elements((_quote->'product_discounts') || (_quote->'order_discounts') || (_quote->'shipping_discounts')) d
      WHERE COALESCE((d->>'amount_cents')::bigint, -1) < 0) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_INVALID';
  END IF;

  -- Snapshot prices/quantities must describe the actual persisted items exactly.
  IF EXISTS (
    WITH expected AS (
      SELECT (line->>'variant_id')::uuid AS variant_id,
             (line->>'quantity')::int AS quantity,
             (line->>'unit_price_cents')::int AS unit_price_cents
      FROM jsonb_array_elements(_quote->'lines') AS line
    ), actual AS (
      SELECT variant_id, SUM(quantity)::int AS quantity, unit_price_cents
      FROM public.order_items WHERE order_id = _order_id
      GROUP BY variant_id, unit_price_cents
    )
    SELECT 1 FROM expected FULL JOIN actual USING (variant_id, quantity, unit_price_cents)
    WHERE expected.variant_id IS NULL OR actual.variant_id IS NULL
  ) THEN RAISE EXCEPTION 'COMMERCE_QUOTE_ITEMS_CHANGED'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
    JOIN public.product_variants v ON v.id=(line->>'variant_id')::uuid
    WHERE v.product_id IS DISTINCT FROM (line->>'product_id')::uuid) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_PRODUCT_MISMATCH';
  END IF;

  _subtotal := (_quote->>'base_subtotal_cents')::bigint;
  _eligible := (_quote->>'eligible_order_subtotal_cents')::bigint;
  _shipping := (_quote->>'shipping_cents')::bigint;
  _shipping_discount := (_quote->>'shipping_discount_cents')::bigint;
  _tax := (_quote->>'tax_cents')::bigint;
  _total := (_quote->>'grand_total_cents')::bigint;
  SELECT COALESCE(SUM((d->>'amount_cents')::bigint), 0) INTO _product_discount FROM jsonb_array_elements(_quote->'product_discounts') d;
  SELECT COALESCE(SUM((d->>'amount_cents')::bigint), 0) INTO _order_discount FROM jsonb_array_elements(_quote->'order_discounts') d;
  IF _subtotal IS NULL OR _eligible IS NULL OR _shipping IS NULL OR _shipping_discount IS NULL OR _tax IS NULL OR _total IS NULL OR
     LEAST(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total, _product_discount, _order_discount) < 0 OR
     GREATEST(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total) > 2147483647 OR
     _eligible <> _subtotal - _product_discount OR _shipping_discount > _shipping OR
     _product_discount <> (SELECT SUM((line->>'product_discount_cents')::bigint) FROM jsonb_array_elements(_quote->'lines') line) OR
     _order_discount > _eligible OR _total <> _eligible - _order_discount + _shipping - _shipping_discount + _tax OR
     (_quote->>'payable_shipping_cents')::bigint IS DISTINCT FROM _shipping - _shipping_discount OR
     (_quote->>'merchandise_total_cents')::bigint IS DISTINCT FROM _eligible - _order_discount OR
     _shipping_discount <> (SELECT COALESCE(SUM((d->>'amount_cents')::bigint), 0) FROM jsonb_array_elements(_quote->'shipping_discounts') d) OR
     _subtotal <> (SELECT COALESCE(SUM(quantity::bigint * unit_price_cents), 0) FROM public.order_items WHERE order_id = _order_id) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_MONEY_MISMATCH';
  END IF;

  _promo_id := (_quote->'promotion'->>'discount_code_id')::uuid;
  IF _promo_id IS NOT NULL THEN
    UPDATE public.discount_codes SET used_count = COALESCE(used_count, 0) + 1
      WHERE id = _promo_id AND status = 'published'
      AND upper(code) = upper(_quote->'promotion'->>'code')
      AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())
      AND (min_subtotal_cents IS NULL OR min_subtotal_cents <= _subtotal)
      AND (max_uses IS NULL OR COALESCE(used_count, 0) < max_uses);
    IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCE_PROMO_NO_LONGER_ELIGIBLE'; END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source' = 'welcome') THEN
    IF _order.user_id IS NULL THEN RAISE EXCEPTION 'COMMERCE_WELCOME_AUTH_REQUIRED'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(_order.user_id::text, 110006));
    PERFORM public.assert_commerce_free_reward_v1(_order.user_id,_quote);
    IF EXISTS (SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 WHERE user_id = _order.user_id AND id <> _order_id) THEN
      RAISE EXCEPTION 'COMMERCE_WELCOME_ALREADY_USED';
    END IF;
    IF EXISTS (SELECT 1 FROM public.commerce_welcome_claims WHERE user_id=_order.user_id) THEN RAISE EXCEPTION 'COMMERCE_WELCOME_ALREADY_USED'; END IF;
    INSERT INTO public.commerce_welcome_claims(user_id, order_id) VALUES (_order.user_id, _order_id);
  END IF;

  IF _quote ? 'free_reward' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome') THEN RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE'; END IF;
  -- Reserve from this quote, not a second read of mutable product flags. The
  -- order lock and transaction also cover promotion/welcome claims above.
  PERFORM public.reserve_commerce_quote_stock(_order_id, _quote);
  UPDATE public.orders SET commerce_quote = _quote, subtotal_cents = _subtotal::int,
    shipping_cents = (_shipping - _shipping_discount)::int, total_cents = _total::int,
    member_tier_snapshot = _quote->'membership_snapshot'->>'tier',
    member_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='member'), 0),
    signup_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome'), 0),
    volume_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'product_discounts') d WHERE d->>'source'='volume'), 0),
    bundle_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'product_discounts') d WHERE d->>'source'='bundle'), 0),
    signup_discount_pct = CASE WHEN _quote ? 'free_reward' THEN (_quote->'free_reward'->>'percent')::int WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome') THEN 10 ELSE 0 END,
    discount_code_id = _promo_id, reward_code = _quote->'promotion'->>'code',
    updated_at = now()
  WHERE id = _order_id;
  RETURN _quote;
END $$;
REVOKE ALL ON FUNCTION public.finalize_commerce_quote(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_commerce_quote(uuid,jsonb) TO service_role;
create or replace function public.finalize_personalized_commerce_quote(_order_id uuid, _quote jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  _order public.orders%rowtype;
  _actual jsonb;
  _expected jsonb;
  _subtotal bigint;
  _eligible bigint;
  _product_discount bigint;
  _order_discount bigint;
  _shipping bigint;
  _shipping_discount bigint;
  _tax bigint;
  _total bigint;
  _promo_id uuid;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'COMMERCE_QUOTE_SERVER_ONLY'; end if;
  select * into _order from public.orders where id = _order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if _order.commerce_quote is not null then
    if _order.commerce_quote <> _quote then raise exception 'COMMERCE_QUOTE_IMMUTABLE'; end if;
    return _order.commerce_quote;
  end if;
  if _order.status <> 'pending' or _order.reservation_released or
     _order.reservation_expires_at is not null then
    raise exception 'COMMERCE_ORDER_NOT_PAYABLE';
  end if;
  if _quote->>'quote_version' is distinct from '2026-09-27.2' or
     coalesce(_quote->>'quote_hash', '') !~ '^[a-f0-9]{64}$' or
     jsonb_typeof(_quote->'lines') is distinct from 'array' or
     jsonb_array_length(_quote->'lines') not between 1 and 100 or
     jsonb_typeof(_quote->'order_discounts') is distinct from 'array' or
     jsonb_array_length(_quote->'order_discounts') > 1 or
     jsonb_typeof(_quote->'product_discounts') is distinct from 'array' or
     jsonb_typeof(_quote->'shipping_discounts') is distinct from 'array' or
     _quote->>'currency' is distinct from _order.currency then
    raise exception 'COMMERCE_QUOTE_INVALID';
  end if;
  if not exists (select 1 from jsonb_array_elements(_quote->'lines') line
       where line->'customization' is not null) or
     exists (select 1 from jsonb_array_elements(_quote->'lines') line
       group by line->>'variant_id', coalesce(line->>'line_key', '') having count(*) > 1) or
     exists (select 1 from jsonb_array_elements(_quote->'lines') line where
       coalesce((line->>'quantity')::int, 0) not between 1 and 100 or
       coalesce((line->>'unit_price_cents')::bigint, -1) < 0 or
       coalesce(line->>'inventory_policy', '') not in ('stock', 'preorder', 'digital') or
       (line->>'base_line_cents')::bigint is distinct from
         (line->>'quantity')::bigint * (line->>'unit_price_cents')::bigint or
       coalesce((line->>'product_discount_cents')::bigint, -1) < 0 or
       coalesce((line->>'eligible_line_cents')::bigint, -1) < 0 or
       (line->>'eligible_line_cents')::bigint is distinct from
         (line->>'base_line_cents')::bigint - (line->>'product_discount_cents')::bigint or
       ((line->'customization' is null) is distinct from (coalesce(line->>'line_key', '') = '')) or
       (line->'customization' is not null and
         (coalesce(line->>'line_key', '') !~ '^[a-f0-9]{64}$' or
          line->'customization'->>'schema_version' is distinct from '1' or
          line->'customization'->>'restock_policy' is distinct from 'blank_only_v1')) or
       line->>'inventory_policy' is distinct from case
         when line->>'product_kind' = 'power_up' then 'digital'
         when line->>'product_kind' = 'physical' and (line->>'preorder')::boolean then 'preorder'
         when line->>'product_kind' = 'physical' and not (line->>'preorder')::boolean then 'stock'
         else null end) or
     exists (select 1 from jsonb_array_elements(
       (_quote->'product_discounts') || (_quote->'order_discounts') || (_quote->'shipping_discounts')) d
       where coalesce((d->>'amount_cents')::bigint, -1) < 0) then
    raise exception 'COMMERCE_QUOTE_INVALID';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'variant_id', oi.variant_id, 'line_key', oi.line_key, 'quantity', oi.quantity,
      'unit_price_cents', oi.unit_price_cents, 'customization', oi.customer_input_snapshot)
      order by oi.variant_id, oi.line_key), '[]'::jsonb)
    into _actual from public.order_items oi where oi.order_id = _order_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'variant_id', (line->>'variant_id')::uuid,
      'line_key', coalesce(line->>'line_key', ''),
      'quantity', (line->>'quantity')::int,
      'unit_price_cents', (line->>'unit_price_cents')::int,
      'customization', line->'customization')
      order by (line->>'variant_id')::uuid, coalesce(line->>'line_key', '')), '[]'::jsonb)
    into _expected from jsonb_array_elements(_quote->'lines') line;
  if _actual <> _expected then raise exception 'COMMERCE_QUOTE_ITEMS_CHANGED'; end if;
  if exists (select 1 from jsonb_array_elements(_quote->'lines') line
    left join public.product_variants v on v.id = (line->>'variant_id')::uuid
    where v.id is null or v.product_id is distinct from (line->>'product_id')::uuid) then
    raise exception 'COMMERCE_QUOTE_PRODUCT_MISMATCH';
  end if;

  _subtotal := (_quote->>'base_subtotal_cents')::bigint;
  _eligible := (_quote->>'eligible_order_subtotal_cents')::bigint;
  _shipping := (_quote->>'shipping_cents')::bigint;
  _shipping_discount := (_quote->>'shipping_discount_cents')::bigint;
  _tax := (_quote->>'tax_cents')::bigint;
  _total := (_quote->>'grand_total_cents')::bigint;
  select coalesce(sum((d->>'amount_cents')::bigint), 0) into _product_discount
    from jsonb_array_elements(_quote->'product_discounts') d;
  select coalesce(sum((d->>'amount_cents')::bigint), 0) into _order_discount
    from jsonb_array_elements(_quote->'order_discounts') d;
  if _subtotal is null or _eligible is null or _shipping is null or
     _shipping_discount is null or _tax is null or _total is null or
     least(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total,
       _product_discount, _order_discount) < 0 or
     greatest(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total) > 2147483647 or
     _eligible <> _subtotal - _product_discount or _shipping_discount > _shipping or
     _product_discount <> (select sum((line->>'product_discount_cents')::bigint)
       from jsonb_array_elements(_quote->'lines') line) or
     _order_discount > _eligible or
     _total <> _eligible - _order_discount + _shipping - _shipping_discount + _tax or
     (_quote->>'payable_shipping_cents')::bigint is distinct from _shipping - _shipping_discount or
     (_quote->>'merchandise_total_cents')::bigint is distinct from _eligible - _order_discount or
     _shipping_discount <> (select coalesce(sum((d->>'amount_cents')::bigint), 0)
       from jsonb_array_elements(_quote->'shipping_discounts') d) or
     _subtotal <> (select coalesce(sum(quantity::bigint * unit_price_cents), 0)
       from public.order_items where order_id = _order_id) then
    raise exception 'COMMERCE_QUOTE_MONEY_MISMATCH';
  end if;

  _promo_id := (_quote->'promotion'->>'discount_code_id')::uuid;
  if _promo_id is not null then
    update public.discount_codes set used_count = coalesce(used_count, 0) + 1
      where id = _promo_id and status = 'published'
      and upper(code) = upper(_quote->'promotion'->>'code')
      and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
      and (min_subtotal_cents is null or min_subtotal_cents <= _subtotal)
      and (max_uses is null or coalesce(used_count, 0) < max_uses);
    if not found then raise exception 'COMMERCE_PROMO_NO_LONGER_ELIGIBLE'; end if;
  end if;

  if exists (select 1 from jsonb_array_elements(_quote->'order_discounts') d
      where d->>'source' = 'welcome') then
    if _order.user_id is null then raise exception 'COMMERCE_WELCOME_AUTH_REQUIRED'; end if;
    perform pg_advisory_xact_lock(hashtextextended(_order.user_id::text, 110006));
    perform public.assert_commerce_free_reward_v1(_order.user_id,_quote);
    if exists (SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 WHERE user_id = _order.user_id AND id <> _order_id) then
      raise exception 'COMMERCE_WELCOME_ALREADY_USED';
    end if;
    IF EXISTS (SELECT 1 FROM public.commerce_welcome_claims WHERE user_id=_order.user_id) THEN RAISE EXCEPTION 'COMMERCE_WELCOME_ALREADY_USED'; END IF;
    insert into public.commerce_welcome_claims(user_id, order_id)
      values (_order.user_id, _order_id);
  end if;

  IF _quote ? 'free_reward' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome') THEN RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE'; END IF;
  perform public.reserve_commerce_quote_stock(_order_id, _quote);
  update public.orders set commerce_quote = _quote, subtotal_cents = _subtotal::int,
    shipping_cents = (_shipping - _shipping_discount)::int, total_cents = _total::int,
    member_tier_snapshot = _quote->'membership_snapshot'->>'tier',
    member_discount_cents = coalesce((select sum((d->>'amount_cents')::int)
      from jsonb_array_elements(_quote->'order_discounts') d where d->>'source'='member'), 0),
    signup_discount_cents = coalesce((select sum((d->>'amount_cents')::int)
      from jsonb_array_elements(_quote->'order_discounts') d where d->>'source'='welcome'), 0),
    volume_discount_cents = coalesce((select sum((d->>'amount_cents')::int)
      from jsonb_array_elements(_quote->'product_discounts') d where d->>'source'='volume'), 0),
    bundle_discount_cents = coalesce((select sum((d->>'amount_cents')::int)
      from jsonb_array_elements(_quote->'product_discounts') d where d->>'source'='bundle'), 0),
    signup_discount_pct = CASE WHEN _quote ? 'free_reward' THEN (_quote->'free_reward'->>'percent')::int WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome') THEN 10 ELSE 0 END,
    discount_code_id = _promo_id, reward_code = _quote->'promotion'->>'code',
    updated_at = now()
    where id = _order_id;
  return _quote;
end;
$$;
REVOKE ALL ON FUNCTION public.finalize_personalized_commerce_quote(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_personalized_commerce_quote(uuid,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
