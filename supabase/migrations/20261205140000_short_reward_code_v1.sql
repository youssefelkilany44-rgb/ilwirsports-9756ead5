-- R-v2: short brand reward code (owner decision 2026-12-05).
--
-- The issued reward code changes from IFR-<32 grant-id hex> to ILWIR- plus 6
-- chars from an unambiguous alphabet (no 0/O, 1/I/L): copy-friendly in the
-- email, on the receipt and on the rewards page. The code becomes a stored
-- grant column with a UNIQUE index; issuance draws with collision retry, and
-- existing grants are backfilled the same way. The code joins the immutable
-- issued terms in the guard trigger. Every read path (quote RPC, receipt
-- RPC, 14-day due selection) now returns the stored code.

BEGIN;

ALTER TABLE public.commerce_free_reward_grants ADD COLUMN IF NOT EXISTS code text;

CREATE UNIQUE INDEX IF NOT EXISTS commerce_free_reward_grants_code_key
  ON public.commerce_free_reward_grants (code);

-- Backfill existing grants with drawn codes (the unique index arbitrates retries).
DO $$
DECLARE g record; new_code text; attempt int;
BEGIN
  FOR g IN SELECT id FROM public.commerce_free_reward_grants WHERE code IS NULL LOOP
    FOR attempt IN 1..25 LOOP
      SELECT string_agg(substring('ABCDEFGHJKMNPQRSTUVWXYZ23456789' FROM ((floor(random()*31)+1)::int) FOR 1),'')
        INTO new_code FROM generate_series(1,6);
      BEGIN
        UPDATE public.commerce_free_reward_grants SET code='ILWIR-'||new_code WHERE id=g.id;
        EXIT;
      EXCEPTION WHEN unique_violation THEN
        -- collision: draw again
      END;
    END LOOP;
  END LOOP;
END $$;

ALTER TABLE public.commerce_free_reward_grants ALTER COLUMN code SET NOT NULL;
ALTER TABLE public.commerce_free_reward_grants
  ADD CONSTRAINT commerce_free_reward_grants_code_format
  CHECK (code ~ '^ILWIR-[2-9A-HJ-KM-NP-Z]{6}$');

CREATE OR REPLACE FUNCTION public.issue_commerce_free_reward_v1(p_claim uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE f public.free_claims%ROWTYPE; r public.commerce_free_reward_policies%ROWTYPE; ts timestamptz; new_code text; attempt int;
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
 FOR attempt IN 1..25 LOOP
  SELECT string_agg(substring('ABCDEFGHJKMNPQRSTUVWXYZ23456789' FROM ((floor(random()*31)+1)::int) FOR 1),'')
    INTO new_code FROM generate_series(1,6);
  BEGIN
   INSERT INTO public.commerce_free_reward_grants(user_id,source_claim_id,source_product_id,policy_revision,issued_targets,issued_min_margin_bps,percent,currency,issued_at,expires_at,issued_scope,code)
   VALUES(f.user_id,f.id,f.product_id,r.revision,r.targets,r.min_margin_bps,r.percent,r.currency,ts,ts+make_interval(days=>r.expiry_days),r.scope,'ILWIR-'||new_code)
   ON CONFLICT(user_id) DO NOTHING;
   EXIT;
  EXCEPTION WHEN unique_violation THEN
   -- Short-code collision with another account's grant: draw again.
  END;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.issue_commerce_free_reward_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.guard_commerce_free_reward_grant_terms_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF ROW(NEW.id,NEW.user_id,NEW.source_claim_id,NEW.source_product_id,NEW.policy_revision,
      NEW.issued_targets,NEW.issued_min_margin_bps,NEW.percent,NEW.currency,NEW.issued_at,NEW.expires_at,NEW.issued_scope,NEW.code)
    IS DISTINCT FROM
    ROW(OLD.id,OLD.user_id,OLD.source_claim_id,OLD.source_product_id,OLD.policy_revision,
      OLD.issued_targets,OLD.issued_min_margin_bps,OLD.percent,OLD.currency,OLD.issued_at,OLD.expires_at,OLD.issued_scope,OLD.code) THEN
    RAISE EXCEPTION 'FREE_REWARD_ISSUED_TERMS_IMMUTABLE' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_commerce_free_reward_grant_terms_v1() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.commerce_free_reward_quote_v1(p_user uuid,p_lines jsonb,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE g public.commerce_free_reward_grants%ROWTYPE;
 s text; receipt jsonb; line jsonb; t jsonb; scope_target jsonb; base numeric; total numeric:=0; net numeric; qty int; unit int; cost int; amount bigint:=0;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'FREE_REWARD_FORBIDDEN'; END IF;
 IF p_user IS NULL THEN RETURN jsonb_build_object('status','none','amount_cents',0); END IF;
 SELECT * INTO g FROM public.commerce_free_reward_grants WHERE user_id=p_user;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','none','amount_cents',0); END IF;
 receipt:=jsonb_build_object('grant_id',g.id,'source_product_id',g.source_product_id,'source_claim_id',g.source_claim_id,'percent',g.percent,'code',g.code,'expires_at',g.expires_at,'policy_revision',g.policy_revision,'effective_policy_revision',g.policy_revision,'currency',g.currency);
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

CREATE OR REPLACE FUNCTION public.commerce_my_free_reward_receipt_v1(p_claim_order_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  g public.commerce_free_reward_grants%ROWTYPE;
  requested_claim uuid;
  source_order uuid;
  source_status text;
  source_mode text;
  source_total integer;
  ledger_status text;
  reward_status text;
  as_of timestamptz := pg_catalog.statement_timestamp();
  unavailable jsonb := '{"state":"unavailable","cart_eligibility":"not_evaluated"}'::jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR actor IS NULL THEN
    RAISE EXCEPTION 'FREE_REWARD_RECEIPT_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  -- The optional order is context, never identity/authorization. Unknown,
  -- foreign, guest, non-claim or ambiguous orders all have the same outcome.
  IF p_claim_order_id IS NOT NULL THEN
    SELECT f.id INTO requested_claim
    FROM public.free_claims f JOIN public.orders o ON o.id = f.order_id
    WHERE f.order_id = p_claim_order_id AND f.user_id = actor
      AND f.email_hash IS NULL AND o.user_id = actor
      AND (SELECT count(*) FROM public.free_claims x WHERE x.order_id = f.order_id) = 1;
    IF NOT FOUND THEN RETURN unavailable; END IF;
  END IF;

  SELECT * INTO g FROM public.commerce_free_reward_grants WHERE user_id = actor;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('state','none','claim_order_id',p_claim_order_id,
      'cart_eligibility','not_evaluated');
  END IF;

  -- Verify the original grant's source relation before exposing its order ID.
  -- The STABLE function uses one statement snapshot for every ownership/state
  -- read. No row locks, current-policy read, event append or mutation is needed.
  SELECT f.order_id, o.status::text, o.payment_mode, o.total_cents
    INTO source_order, source_status, source_mode, source_total
  FROM public.free_claims f JOIN public.orders o ON o.id = f.order_id
  WHERE f.id = g.source_claim_id AND f.user_id = actor AND f.email_hash IS NULL
    AND f.product_id = g.source_product_id AND o.user_id = actor
    AND (SELECT count(*) FROM public.free_claims x WHERE x.order_id = f.order_id) = 1;
  IF NOT FOUND THEN RETURN unavailable; END IF;

  -- Same non-cart state precedence as the current issued-terms quote authority.
  -- This projection never claims cart eligibility or returns discount cents.
  SELECT o.status::text INTO ledger_status
  FROM public.commerce_welcome_claims c JOIN public.orders o ON o.id = c.order_id
  WHERE c.user_id = actor;
  IF FOUND THEN
    reward_status := CASE
      WHEN ledger_status IN ('paid','packed','shipped','delivered','refund_requested','refunded') THEN 'redeemed'
      WHEN ledger_status IN ('pending','pending_review') THEN 'reserved'
      ELSE 'reservation_review' END;
  ELSIF g.expires_at <= as_of THEN
    reward_status := 'expired';
  ELSIF EXISTS (SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 WHERE user_id = actor) THEN
    reward_status := 'not_first_purchase';
  ELSIF source_status IS NULL OR source_status NOT IN ('paid','packed','shipped','delivered')
    OR source_mode IS DISTINCT FROM 'free' OR source_total IS DISTINCT FROM 0
    OR (g.issued_scope IS NOT NULL AND
      public.commerce_free_reward_scope_shape_v1(g.issued_scope,g.issued_targets) IS NOT TRUE) THEN
    reward_status := 'source_unavailable';
  ELSE
    reward_status := 'available';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'state','grant','status',reward_status,
    'grant_id',g.id,'source_claim_id',g.source_claim_id,'source_order_id',source_order,
    'source_product_id',g.source_product_id,'issued_at',g.issued_at,'expires_at',g.expires_at,
    'percent',g.percent,'code',g.code,
    'currency',g.currency,'policy_revision',g.policy_revision,
    'claim_order_id',p_claim_order_id,
    'claim_relation',CASE WHEN p_claim_order_id IS NULL THEN 'not_requested'
      WHEN requested_claim = g.source_claim_id THEN 'source_claim' ELSE 'other_claim' END,
    'cart_eligibility','not_evaluated');
END $$;
-- Grant only this read projection. Do not grant private-table access, expose a
-- service actor parameter, change existing ACLs, or grant issuance capability.
REVOKE ALL ON FUNCTION public.commerce_my_free_reward_receipt_v1(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.commerce_my_free_reward_receipt_v1(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.free_reward_14d_due_v1(p_limit integer DEFAULT 50)
RETURNS TABLE(grant_id uuid, user_id uuid, percent integer, code text, expires_at timestamptz,
              issued_targets jsonb, cycle integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT g.id, g.user_id, g.percent, g.code,
         g.expires_at, g.issued_targets, g.reminder_cycle_count + 1
  FROM public.commerce_free_reward_grants g
  WHERE g.expires_at > pg_catalog.now()
    AND coalesce(g.last_reminder_sent_at, g.issued_at) <= pg_catalog.now() - interval '14 days'
    AND NOT EXISTS (SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 b WHERE b.user_id = g.user_id)
  ORDER BY coalesce(g.last_reminder_sent_at, g.issued_at)
  LIMIT greatest(1, least(coalesce(p_limit, 50), 200));
$$;
REVOKE ALL ON FUNCTION public.free_reward_14d_due_v1(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.free_reward_14d_due_v1(integer) TO service_role;


NOTIFY pgrst, 'reload schema';
COMMIT;
