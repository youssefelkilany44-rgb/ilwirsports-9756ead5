-- allow-truncate: privilege-name checks and an immutable-receipt denial trigger only; no TRUNCATE statement is executed.
-- R101 / T067: target-pinned checkout creation and recovery.
-- Derived from the prior reviewed R77 candidate; no provider call or payment activation.
-- Actual target migration history and finalizers checked atomically before DDL.
-- Single-use, independently reviewed migration preimage. The exact owner and
-- history/finalizer digest must be supplied by the isolated-target grant.
DO $checkout_preimage$
DECLARE approved_owner text:='postgres';
 approved_hash text:='0b3ce261db7c47d37357003f35cb61d4a46daaa7675afc0abbbc0d2e0ca62783';
 observed_hash text;
BEGIN
 IF coalesce(approved_owner,'')='' OR current_user<>approved_owner OR current_user IN ('anon','authenticated','service_role')
  OR coalesce(approved_hash,'') !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'CHECKOUT_EXACT_HISTORY_GRANT_REQUIRED'; END IF;
 IF to_regclass('supabase_migrations.schema_migrations') IS NULL OR
    to_regprocedure('public.finalize_commerce_quote(uuid,jsonb)') IS NULL OR
    to_regprocedure('public.finalize_personalized_commerce_quote(uuid,jsonb)') IS NULL
 THEN RAISE EXCEPTION 'CHECKOUT_HISTORY_OR_FINALIZER_MISSING'; END IF;
 IF to_regclass('public.store_checkout_creation_receipts') IS NOT NULL OR
    to_regclass('public.omni_checkout_creation_attempts_v1') IS NOT NULL OR EXISTS(
    SELECT 1 FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace WHERE n.nspname='public' AND f.proname IN
      ('omni_checkout_receipt_immutable_v1','omni_checkout_creation_immutable_v1',
       'store_checkout_evidence_hash_v1','recover_store_checkout_creation_v1','create_store_checkout_once_v1',
       'lookup_store_checkout_creation_v1','create_store_checkout_order_v1'))
 THEN RAISE EXCEPTION 'CHECKOUT_ALTERNATE_OR_ALREADY_APPLIED'; END IF;
 SELECT pre.history_sha256 INTO observed_hash FROM (
WITH history AS (
 SELECT jsonb_agg(to_jsonb(h) ORDER BY h.version) AS rows FROM supabase_migrations.schema_migrations h
), finalizers AS (
 SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner),p.proacl::text,p.proconfig) ORDER BY p.oid::regprocedure::text) AS rows
 FROM pg_proc p WHERE p.oid IN ('public.finalize_commerce_quote(uuid,jsonb)'::regprocedure,'public.finalize_personalized_commerce_quote(uuid,jsonb)'::regprocedure)
)
SELECT CASE WHEN history.rows IS NULL OR finalizers.rows IS NULL THEN NULL ELSE
 encode(sha256(convert_to(jsonb_build_array(current_user,history.rows,finalizers.rows)::text,'UTF8')),'hex') END AS history_sha256
FROM history CROSS JOIN finalizers
 ) pre;
 IF observed_hash IS DISTINCT FROM approved_hash THEN RAISE EXCEPTION 'CHECKOUT_HISTORY_PREIMAGE_CHANGED'; END IF;
END $checkout_preimage$;
CREATE TABLE public.store_checkout_creation_receipts (
 request_id uuid PRIMARY KEY,
 actor_id uuid, guest_secret_hash text,
 request_hash text NOT NULL CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 quote_hash text NOT NULL CHECK(quote_hash ~ '^[a-f0-9]{64}$'),
 order_id uuid UNIQUE NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
 checkout_evidence_hash text NOT NULL CHECK(checkout_evidence_hash ~ '^[a-f0-9]{64}$'),
 committed_total_cents bigint NOT NULL CHECK(committed_total_cents>0 AND committed_total_cents<=9007199254740991),
 committed_currency text NOT NULL CHECK(committed_currency ~ '^[A-Z]{3}$'),
 committed_payment_mode text NOT NULL CHECK(committed_payment_mode IN ('sandbox','live')),
 original_guest_token_hash text CHECK(original_guest_token_hash ~ '^[a-f0-9]{64}$'),
 original_guest_expires_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((actor_id IS NOT NULL AND guest_secret_hash IS NULL AND original_guest_token_hash IS NULL AND original_guest_expires_at IS NULL) OR
       (actor_id IS NULL AND guest_secret_hash IS NOT NULL AND guest_secret_hash ~ '^[a-f0-9]{64}$' AND original_guest_token_hash IS NOT NULL AND original_guest_expires_at IS NOT NULL))
);
ALTER TABLE public.store_checkout_creation_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_checkout_creation_receipts FROM PUBLIC,anon,authenticated,service_role;
-- Target postgres public-table defaults grant sandbox_exec SELECT/INSERT.
-- This immutable receipt contains private order proof; explicit removal is
-- required even when existing table ACLs were already fenced.
DO $checkout_sandbox_acl$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='sandbox_exec') THEN
  REVOKE ALL ON public.store_checkout_creation_receipts FROM sandbox_exec;
  IF has_table_privilege('sandbox_exec','public.store_checkout_creation_receipts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_any_column_privilege('sandbox_exec','public.store_checkout_creation_receipts','SELECT,INSERT,UPDATE,REFERENCES')
  THEN RAISE EXCEPTION 'CHECKOUT_RECEIPT_EFFECTIVE_SANDBOX_ACL'; END IF;
 END IF;
END $checkout_sandbox_acl$;
CREATE INDEX store_checkout_creation_actor_quote ON public.store_checkout_creation_receipts(actor_id,quote_hash,request_hash) WHERE actor_id IS NOT NULL;
CREATE FUNCTION public.omni_checkout_receipt_immutable_v1() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'CHECKOUT_RECEIPT_IMMUTABLE'; END $$;
REVOKE ALL ON FUNCTION public.omni_checkout_receipt_immutable_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER omni_checkout_receipt_immutable_v1 BEFORE UPDATE OR DELETE ON public.store_checkout_creation_receipts
 FOR EACH ROW EXECUTE FUNCTION public.omni_checkout_receipt_immutable_v1();
CREATE TRIGGER omni_checkout_receipt_truncate_immutable_v1 BEFORE TRUNCATE ON public.store_checkout_creation_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION public.omni_checkout_receipt_immutable_v1();

-- Exact committed order + item evidence. Lock parent and rows before hashing;
-- mutable lifecycle columns (status, guest access expiry, guest-to-member link) are deliberately excluded.
-- Original actor and guest creation proof are held in the immutable receipt, not inferred from the mutable order.
CREATE FUNCTION public.store_checkout_evidence_hash_v1(p_order_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders%ROWTYPE; lines jsonb; n integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
 PERFORM 1 FROM public.order_items WHERE order_id=p_order_id ORDER BY id FOR SHARE;
 SELECT count(*),jsonb_agg(jsonb_build_array(id,variant_id,quantity,line_key,customer_input_snapshot,unit_price_cents,product_title,variant_label,package_snapshot) ORDER BY id)
 INTO n,lines FROM public.order_items WHERE order_id=p_order_id;
 IF n<1 OR n>200 THEN RAISE EXCEPTION 'checkout_item_evidence_invalid'; END IF;
 RETURN encode(sha256(convert_to(jsonb_build_array(
 o.id,o.guest_email,o.payment_mode,o.currency,o.total_cents,
 o.shipping_name,o.shipping_phone,o.shipping_address,o.shipping_city,o.shipping_postcode,o.shipping_country,o.notes,
 o.member_tier_snapshot,o.member_discount_pct,o.gwp_offer_id,o.commerce_quote,lines)::text,'UTF8')),'hex');
END $$;
REVOKE ALL ON FUNCTION public.store_checkout_evidence_hash_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.recover_store_checkout_creation_v1(p_request_id uuid,p_actor uuid,p_secret_hash text,p_request_hash text,p_quote_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.store_checkout_creation_receipts%ROWTYPE; o public.orders%ROWTYPE; evidence text; access_state text:='ready';
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_request_id='00000000-0000-0000-0000-000000000000'::uuid
   OR (p_actor IS NULL AND coalesce(p_secret_hash,'') !~ '^[a-f0-9]{64}$')
   OR (p_actor IS NOT NULL AND p_secret_hash IS NOT NULL)
   OR (p_request_hash IS NOT NULL AND p_request_hash !~ '^[a-f0-9]{64}$') OR coalesce(p_quote_hash,'') !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'invalid_creation_identity'; END IF;
 IF p_actor IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('store.checkout.actor:'||p_actor::text,0)); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('store.checkout.creation:'||p_request_id::text,0));
 SELECT * INTO r FROM public.store_checkout_creation_receipts WHERE request_id=p_request_id;
 IF NOT FOUND THEN
   -- A different request is NEVER rebound to an old order. An identical
   -- open member order requires reconciliation of the original attempt.
   IF p_request_hash IS NOT NULL AND p_actor IS NOT NULL AND EXISTS(
      SELECT 1 FROM public.store_checkout_creation_receipts cr JOIN public.orders oo ON oo.id=cr.order_id
      WHERE cr.actor_id=p_actor AND cr.quote_hash=p_quote_hash AND oo.user_id=p_actor
        AND oo.status::text IN ('pending','pending_review'))
   THEN RAISE EXCEPTION 'checkout_reconciliation_required'; END IF;
   RETURN NULL;
 END IF;
 IF r.actor_id IS DISTINCT FROM p_actor OR r.guest_secret_hash IS DISTINCT FROM p_secret_hash OR
    (p_request_hash IS NOT NULL AND r.request_hash IS DISTINCT FROM p_request_hash) OR r.quote_hash IS DISTINCT FROM p_quote_hash
 THEN RAISE EXCEPTION 'creation_scope_or_request_mismatch' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=r.order_id FOR UPDATE;
 IF NOT FOUND OR (p_actor IS NOT NULL AND o.user_id IS DISTINCT FROM p_actor)
 THEN RAISE EXCEPTION 'creation_receipt_unavailable'; END IF;
 -- Access state is not payment state. This classification does not restore
 -- a guest capability. Only the immutable receipt is projected to proof-only callers.
 IF p_actor IS NULL AND (o.user_id IS NOT NULL OR o.guest_token IS NULL
       OR o.guest_expires_at IS NULL OR least(o.guest_expires_at,r.original_guest_expires_at)<=clock_timestamp()
       OR encode(sha256(convert_to(o.guest_token::text,'UTF8')),'hex') IS DISTINCT FROM r.original_guest_token_hash) THEN
   access_state:=CASE WHEN o.user_id IS NOT NULL THEN 'linked' ELSE 'expired' END;
 END IF;
 -- The same historical projection for ready, expired and linked. No current
 -- order/payment status, token, identity, private fields or authorization.
 -- Later legitimate order changes cannot invalidate original creation evidence.
 IF p_request_hash IS NULL OR access_state<>'ready' THEN
   RETURN jsonb_build_object('request_id',p_request_id,'state',access_state,
     'evidence_hash',r.checkout_evidence_hash,'order_id',r.order_id,'quote_hash',r.quote_hash,
     'total_cents',r.committed_total_cents,'currency',r.committed_currency,
     'payment_mode',r.committed_payment_mode,'receipt_at',r.created_at);
 END IF;
 -- Exact request replay ONLY: current quote/item evidence and original active
 -- guest capability must still match; payment initiation remains separately gated.
 IF o.commerce_quote->>'quote_hash' IS DISTINCT FROM p_quote_hash
 THEN RAISE EXCEPTION 'creation_receipt_unavailable'; END IF;
 evidence:=public.store_checkout_evidence_hash_v1(o.id);
 IF evidence IS DISTINCT FROM r.checkout_evidence_hash
    OR o.total_cents::bigint IS DISTINCT FROM r.committed_total_cents
    OR o.currency IS DISTINCT FROM r.committed_currency
    OR o.payment_mode IS DISTINCT FROM r.committed_payment_mode
 THEN RAISE EXCEPTION 'checkout_evidence_changed'; END IF;
 RETURN jsonb_build_object('request_id',p_request_id,'order',to_jsonb(o),'created',false,'evidence_hash',evidence);
END $$;
REVOKE ALL ON FUNCTION public.recover_store_checkout_creation_v1(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.recover_store_checkout_creation_v1(uuid,uuid,text,text,text) TO service_role;

CREATE FUNCTION public.create_store_checkout_once_v1(p_request_id uuid,p_actor uuid,p_secret_hash text,p_request_hash text,p_quote_hash text,
 p_request_text text,p_order jsonb,p_items jsonb,p_quote jsonb,p_cart uuid,p_cart_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE prior jsonb; oid uuid; saved public.orders%ROWTYPE; finalized jsonb; req jsonb; snap jsonb; evidence text;
  expected_lines jsonb; actual_lines jsonb; purchased_lines jsonb; source_lines jsonb; expected_cart_ids jsonb; deleted_cart_ids jsonb; n integer; physical boolean;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 -- Explicit outer RPC transaction locks, same actor-then-request order as recovery.
 -- Nested xact locks already survive to outer commit; repeat acquisition makes
 -- the create transaction's lock boundary independent of helper implementation.
 IF p_request_id IS NULL OR coalesce(p_request_hash,'') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'invalid_creation_identity'; END IF;
 -- Validate original canonical request before even the replay branch.
 IF p_request_text IS NULL OR length(p_request_text)>100000 OR encode(sha256(convert_to(p_request_text,'UTF8')),'hex') IS DISTINCT FROM p_request_hash
 THEN RAISE EXCEPTION 'request_digest_mismatch'; END IF;
 req:=p_request_text::jsonb;
 IF jsonb_typeof(req) IS DISTINCT FROM 'object' OR req->>'expected_quote_hash' IS DISTINCT FROM p_quote_hash
 THEN RAISE EXCEPTION 'request_digest_mismatch'; END IF;
 IF p_actor IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('store.checkout.actor:'||p_actor::text,0)); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('store.checkout.creation:'||p_request_id::text,0));
 prior:=public.recover_store_checkout_creation_v1(p_request_id,p_actor,p_secret_hash,p_request_hash,p_quote_hash);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF jsonb_typeof(p_order) IS DISTINCT FROM 'object' OR jsonb_typeof(p_quote) IS DISTINCT FROM 'object'
   OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 200
   OR jsonb_typeof(p_quote->'lines') IS DISTINCT FROM 'array'
   OR p_quote->>'quote_hash' IS DISTINCT FROM p_quote_hash OR p_quote->>'quote_version' NOT IN ('2026-09-06.1','2026-09-27.2')
   OR p_order->>'currency' IS DISTINCT FROM p_quote->>'currency' OR coalesce(p_order->>'payment_mode','') NOT IN ('sandbox','live')
   OR coalesce((p_quote->>'grand_total_cents')::bigint,0)<=0
 THEN RAISE EXCEPTION 'invalid_checkout_snapshot'; END IF;
 physical:=p_quote->>'shipping_region' IS NOT NULL;
 IF ROW(p_order->>'shipping_name',p_order->>'shipping_phone',p_order->>'notes',p_order->>'guest_email')
     IS DISTINCT FROM ROW(req->>'shipping_name',req->>'shipping_phone',req->>'notes',req->>'email')
   OR p_order->>'shipping_country' IS DISTINCT FROM coalesce(p_quote->>'shipping_region','MY')
   OR p_order->>'member_tier_snapshot' IS DISTINCT FROM p_quote->'membership_snapshot'->>'tier'
   OR (p_order->>'member_discount_pct')::integer IS DISTINCT FROM
      (CASE p_quote->'membership_snapshot'->>'tier' WHEN 'elite' THEN 10 WHEN 'pro' THEN 5 ELSE 0 END)
   OR p_order->>'gwp_offer_id' IS DISTINCT FROM (SELECT x->>'gift_offer_id' FROM jsonb_array_elements(p_quote->'lines') x WHERE x->>'gift_offer_id' IS NOT NULL LIMIT 1)
   OR ROW(p_order->>'shipping_address',p_order->>'shipping_city',p_order->>'shipping_postcode') IS DISTINCT FROM
     ROW(CASE WHEN physical THEN req->>'shipping_address' END,CASE WHEN physical THEN req->>'shipping_city' END,CASE WHEN physical THEN req->>'shipping_postcode' END)
 THEN RAISE EXCEPTION 'order_request_mismatch'; END IF;
 -- Compare the ordered per-line price/customization evidence supplied to the
 -- writer with the verified quote. The existing finalizers remain authoritative.
 SELECT jsonb_agg(jsonb_build_array(x->'variant_id',x->'quantity',coalesce(x->>'line_key',''),coalesce(x->'customization','null'::jsonb),x->'unit_price_cents') ORDER BY i)
 INTO expected_lines FROM jsonb_array_elements(p_quote->'lines') WITH ORDINALITY q(x,i);
 SELECT jsonb_agg(jsonb_build_array(x->'variant_id',x->'quantity',coalesce(x->>'line_key',''),coalesce(x->'customer_input_snapshot','null'::jsonb),x->'unit_price_cents') ORDER BY i)
 INTO actual_lines FROM jsonb_array_elements(p_items) WITH ORDINALITY q(x,i);
 IF expected_lines IS NULL OR actual_lines IS DISTINCT FROM expected_lines THEN RAISE EXCEPTION 'checkout_line_evidence_mismatch'; END IF;
 PERFORM 1 FROM public.product_variants v WHERE v.id IN (SELECT (x->>'variant_id')::uuid FROM jsonb_array_elements(p_items) x) ORDER BY v.id FOR SHARE;
 PERFORM 1 FROM public.products p WHERE p.id IN (
   SELECT v.product_id FROM public.product_variants v WHERE v.id IN (SELECT (x->>'variant_id')::uuid FROM jsonb_array_elements(p_items) x)
 ) ORDER BY p.id FOR SHARE;
 PERFORM 1 FROM public.product_packages pp WHERE pp.id IN (
   SELECT v.package_id FROM public.product_variants v WHERE v.id IN (SELECT (x->>'variant_id')::uuid FROM jsonb_array_elements(p_items) x)
 ) ORDER BY pp.id FOR SHARE;
 IF EXISTS (
   SELECT 1 FROM jsonb_array_elements(p_items) WITH ORDINALITY i(x,k)
   LEFT JOIN public.product_variants v ON v.id=(i.x->>'variant_id')::uuid
   LEFT JOIN public.products p ON p.id=v.product_id
   LEFT JOIN public.product_packages pp ON pp.id=v.package_id
   WHERE v.id IS NULL OR p.id IS NULL OR (v.package_id IS NOT NULL AND pp.id IS NULL)
     OR i.x->>'product_title' IS DISTINCT FROM
       (CASE WHEN (p_quote->'lines'->((i.k-1)::integer))->>'gift_offer_id' IS NOT NULL THEN 'Free gift: ' ELSE '' END)||p.title
     OR i.x->>'variant_label' IS DISTINCT FROM nullif(concat_ws(' / ',nullif(pp.title,''),nullif(v.size,''),nullif(v.color,'')),'')
     OR coalesce(i.x->'package_snapshot','null'::jsonb) IS DISTINCT FROM
       CASE WHEN pp.id IS NULL THEN 'null'::jsonb ELSE jsonb_build_object('code',pp.code,'title',pp.title,'included_items',pp.included_items,'campaign_eligible',pp.campaign_eligible) END
 ) THEN RAISE EXCEPTION 'checkout_item_catalog_snapshot_changed'; END IF;
 -- Compare the requested non-gift variant/quantity/customization multiset
 -- (resolved quote snapshots contain additional server-owned fields).
 SELECT coalesce(jsonb_agg(y ORDER BY y::text),'[]'::jsonb) INTO purchased_lines FROM (
  SELECT jsonb_build_array(x->'variant_id',x->'quantity',
   CASE WHEN jsonb_typeof(x->'customization')='object' THEN jsonb_build_object('config_revision',x->'customization'->'config_revision','values',x->'customization'->'values') ELSE 'null'::jsonb END) y
  FROM jsonb_array_elements(p_quote->'lines') q(x) WHERE x->>'gift_offer_id' IS NULL) z;
 IF p_actor IS NULL THEN
   IF p_cart IS NOT NULL OR p_cart_items IS DISTINCT FROM '[]'::jsonb OR nullif(btrim(req->>'email'),'') IS NULL
     OR jsonb_typeof(req->'items') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'guest_order_binding_invalid'; END IF;
   SELECT coalesce(jsonb_agg(y ORDER BY y::text),'[]'::jsonb) INTO source_lines FROM (
    SELECT jsonb_build_array(x->'variant_id',x->'quantity',coalesce(x->'customization','null'::jsonb)) y
    FROM jsonb_array_elements(req->'items') q(x)) z;
 ELSE
   IF p_cart IS NULL OR jsonb_typeof(p_cart_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_cart_items)<1
      OR req->>'email' IS NOT NULL THEN RAISE EXCEPTION 'member_cart_binding_invalid'; END IF;
   PERFORM 1 FROM public.carts WHERE id=p_cart AND user_id=p_actor FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'cart_changed'; END IF;
   PERFORM 1 FROM public.cart_items WHERE cart_id=p_cart ORDER BY id FOR UPDATE;
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'variant_id',variant_id,'quantity',quantity,
     'customer_input_snapshot',customer_input_snapshot) ORDER BY id),'[]'::jsonb) INTO snap FROM public.cart_items WHERE cart_id=p_cart;
   IF snap IS DISTINCT FROM p_cart_items THEN RAISE EXCEPTION 'cart_changed'; END IF;
   SELECT coalesce(jsonb_agg(y ORDER BY y::text),'[]'::jsonb) INTO source_lines FROM (
     SELECT jsonb_build_array(x->'variant_id',x->'quantity',
       CASE WHEN jsonb_typeof(x->'customer_input_snapshot')='object' THEN jsonb_build_object('config_revision',x->'customer_input_snapshot'->'config_revision','values',x->'customer_input_snapshot'->'values') ELSE 'null'::jsonb END) y
     FROM jsonb_array_elements(snap) q(x)) z;
 END IF;
 IF purchased_lines IS DISTINCT FROM source_lines THEN RAISE EXCEPTION 'checkout_request_lines_mismatch'; END IF;
 INSERT INTO public.orders(user_id,status,currency,payment_mode,shipping_name,shipping_phone,shipping_address,shipping_city,shipping_postcode,
  shipping_country,notes,guest_email,guest_token,guest_expires_at,member_tier_snapshot,member_discount_pct,gwp_offer_id)
 VALUES(p_actor,'pending',p_order->>'currency',p_order->>'payment_mode',p_order->>'shipping_name',p_order->>'shipping_phone',
  p_order->>'shipping_address',p_order->>'shipping_city',p_order->>'shipping_postcode',p_order->>'shipping_country',p_order->>'notes',p_order->>'guest_email',
  CASE WHEN p_actor IS NULL THEN gen_random_uuid() ELSE NULL END,CASE WHEN p_actor IS NULL THEN now()+interval '30 days' ELSE NULL END,
  p_order->>'member_tier_snapshot',(p_order->>'member_discount_pct')::integer,(p_order->>'gwp_offer_id')::uuid) RETURNING id INTO oid;
 INSERT INTO public.order_items(order_id,variant_id,quantity,line_key,customer_input_snapshot,unit_price_cents,product_title,variant_label,package_snapshot)
 SELECT oid,x.variant_id,x.quantity,x.line_key,x.customer_input_snapshot,x.unit_price_cents,x.product_title,x.variant_label,x.package_snapshot
 FROM jsonb_to_recordset(p_items) AS x(variant_id uuid,quantity integer,line_key text,customer_input_snapshot jsonb,unit_price_cents integer,product_title text,variant_label text,package_snapshot jsonb);
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>jsonb_array_length(p_items) THEN RAISE EXCEPTION 'checkout_items_write_mismatch'; END IF;
 IF p_quote->>'quote_version'='2026-09-27.2' THEN finalized:=public.finalize_personalized_commerce_quote(oid,p_quote);
 ELSIF p_quote->>'quote_version'='2026-09-06.1' THEN finalized:=public.finalize_commerce_quote(oid,p_quote);
 ELSE RAISE EXCEPTION 'unknown_quote_version'; END IF;
 SELECT * INTO saved FROM public.orders WHERE id=oid FOR UPDATE;
 IF NOT FOUND OR finalized IS DISTINCT FROM p_quote OR saved.commerce_quote IS DISTINCT FROM p_quote
  OR saved.user_id IS DISTINCT FROM p_actor OR saved.total_cents::bigint IS DISTINCT FROM (p_quote->>'grand_total_cents')::bigint
  OR saved.currency IS DISTINCT FROM p_order->>'currency' OR saved.payment_mode IS DISTINCT FROM p_order->>'payment_mode'
 THEN RAISE EXCEPTION 'quote_commit_unverified'; END IF;
 evidence:=public.store_checkout_evidence_hash_v1(oid);
 INSERT INTO public.store_checkout_creation_receipts(request_id,actor_id,guest_secret_hash,request_hash,quote_hash,order_id,checkout_evidence_hash,committed_total_cents,committed_currency,committed_payment_mode,original_guest_token_hash,original_guest_expires_at)
 VALUES(p_request_id,p_actor,p_secret_hash,p_request_hash,p_quote_hash,oid,evidence,saved.total_cents,saved.currency,saved.payment_mode,
   CASE WHEN p_actor IS NULL THEN encode(sha256(convert_to(saved.guest_token::text,'UTF8')),'hex') ELSE NULL END,
   CASE WHEN p_actor IS NULL THEN saved.guest_expires_at ELSE NULL END);
 IF p_actor IS NOT NULL THEN
  -- Delete only the locked, purchased IDs with exactly the reviewed values.
  -- Even if another cart writer changes its locking behavior, a new line
  -- cannot be removed by this transaction. The exact deleted set is verified.
  SELECT jsonb_agg((x->>'id')::uuid ORDER BY (x->>'id')::uuid)
    INTO expected_cart_ids FROM jsonb_array_elements(p_cart_items) x;
  WITH removed AS (
    DELETE FROM public.cart_items ci
    USING jsonb_to_recordset(p_cart_items) AS x(id uuid,variant_id uuid,quantity integer,customer_input_snapshot jsonb)
    WHERE ci.cart_id=p_cart AND ci.id=x.id AND ci.variant_id=x.variant_id
      AND ci.quantity=x.quantity AND ci.customer_input_snapshot IS NOT DISTINCT FROM x.customer_input_snapshot
    RETURNING ci.id
  ) SELECT count(*),jsonb_agg(id ORDER BY id) INTO n,deleted_cart_ids FROM removed;
  IF n<>jsonb_array_length(p_cart_items) OR deleted_cart_ids IS DISTINCT FROM expected_cart_ids
  THEN RAISE EXCEPTION 'cart_changed'; END IF;
 END IF;
 RETURN jsonb_build_object('request_id',p_request_id,'order',to_jsonb(saved),'created',true,'evidence_hash',evidence);
END $$;
REVOKE ALL ON FUNCTION public.create_store_checkout_once_v1(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_store_checkout_once_v1(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb) TO service_role;
-- Reassert the complete function allowlist even under target-specific defaults.
DO $checkout_rpc_acl$
DECLARE sig text; role_name text;
BEGIN
 FOREACH sig IN ARRAY ARRAY[
  'public.omni_checkout_receipt_immutable_v1()',
  'public.store_checkout_evidence_hash_v1(uuid)',
  'public.recover_store_checkout_creation_v1(uuid,uuid,text,text,text)',
  'public.create_store_checkout_once_v1(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb)'
 ] LOOP
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='sandbox_exec') THEN
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM sandbox_exec',sig);
  END IF;
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec') LOOP
   IF has_function_privilege(role_name,sig,'EXECUTE') THEN RAISE EXCEPTION 'CHECKOUT_RPC_ACL: % %',role_name,sig; END IF;
  END LOOP;
 END LOOP;
 IF NOT has_function_privilege('service_role','public.recover_store_checkout_creation_v1(uuid,uuid,text,text,text)','EXECUTE')
  OR NOT has_function_privilege('service_role','public.create_store_checkout_once_v1(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb)','EXECUTE')
  OR has_function_privilege('service_role','public.store_checkout_evidence_hash_v1(uuid)','EXECUTE')
  OR has_table_privilege('service_role','public.store_checkout_creation_receipts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
  OR public.admin_payment_readiness_v2()->'accepting_new_payments' IS DISTINCT FROM 'false'::jsonb
 THEN RAISE EXCEPTION 'CHECKOUT_RPC_ACL_OR_RUNTIME_HOLD_CHANGED'; END IF;
END $checkout_rpc_acl$;
NOTIFY pgrst,'reload schema';
