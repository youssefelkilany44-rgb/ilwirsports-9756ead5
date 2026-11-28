-- R112: bind an unstarted test checkout to verified Live authority exactly once.
-- Existing receipts, money attempts, and stock/discount snapshots remain immutable.
SET LOCAL lock_timeout = '5s';
DO $preflight$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.guard_commerce_quote()')) IS DISTINCT FROM 'd63a0f458dc48cb401bd8aab84799293' THEN RAISE EXCEPTION 'R112_PREIMAGE:guard_commerce_quote'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.begin_store_payment_attempt(uuid,text,text)')) IS DISTINCT FROM '6501ddb1ab64797f94d48a38dfa2b0ee' THEN RAISE EXCEPTION 'R112_PREIMAGE:begin_store_payment_attempt'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.claim_store_manual_payment_v1(uuid,uuid,uuid,text,text,text,boolean)')) IS DISTINCT FROM 'faf62e4de42b5126ca0ad26b09a5cc8f' THEN RAISE EXCEPTION 'R112_PREIMAGE:claim_store_manual_payment_v1'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.recover_store_checkout_creation_v1(uuid,uuid,text,text,text)')) IS DISTINCT FROM 'e0e90a009e34e845f4c3581963772d45' THEN RAISE EXCEPTION 'R112_PREIMAGE:recover_store_checkout_creation_v1'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.recover_store_checkout_journey_v1(uuid,uuid,text,text,text)')) IS DISTINCT FROM '17f5777fdcc2d64aa5cd2e565c282843' THEN RAISE EXCEPTION 'R112_PREIMAGE:recover_store_checkout_journey_v1'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.store_checkout_evidence_hash_v1(uuid)')) IS DISTINCT FROM '26cf43d8039e0cb8d5e3059b49ac8f25' THEN RAISE EXCEPTION 'R112_PREIMAGE:store_checkout_evidence_hash_v1'; END IF;
END $preflight$;

CREATE TABLE public.store_checkout_live_rebindings_v1 (
 order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE RESTRICT,
 switched_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.store_checkout_upload_bindings_v1 (
 order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
 path text PRIMARY KEY,
 payment_mode text NOT NULL CHECK(payment_mode IN ('sandbox','live')),
 payment_revision integer NOT NULL CHECK(payment_revision IN (0,1)),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.store_checkout_live_rebindings_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_checkout_upload_bindings_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_checkout_live_rebindings_v1, public.store_checkout_upload_bindings_v1 FROM PUBLIC,anon,authenticated,service_role;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='sandbox_exec') THEN
  EXECUTE 'REVOKE ALL ON public.store_checkout_live_rebindings_v1, public.store_checkout_upload_bindings_v1 FROM sandbox_exec';
 END IF;
END $$;
CREATE FUNCTION public.store_checkout_mode_matches_v1(p_order_id uuid,p_original text,p_current text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM public.store_checkout_live_rebindings_v1 WHERE order_id=p_order_id)
  THEN p_original='sandbox' AND p_current='live' ELSE p_original IS NOT DISTINCT FROM p_current END
$$;
REVOKE ALL ON FUNCTION public.store_checkout_mode_matches_v1(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.store_checkout_original_evidence_hash_v1(p_order_id uuid,p_original_mode text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 o.id,o.guest_email,p_original_mode,o.currency,o.total_cents,
 o.shipping_name,o.shipping_phone,o.shipping_address,o.shipping_city,o.shipping_postcode,o.shipping_country,o.notes,
 o.member_tier_snapshot,o.member_discount_pct,o.gwp_offer_id,o.commerce_quote,lines)::text,'UTF8')),'hex');
END $function$;

REVOKE ALL ON FUNCTION public.store_checkout_original_evidence_hash_v1(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.recover_store_checkout_creation_v1(p_request_id uuid, p_actor uuid, p_secret_hash text, p_request_hash text, p_quote_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 evidence:=public.store_checkout_original_evidence_hash_v1(o.id,r.committed_payment_mode);
 IF evidence IS DISTINCT FROM r.checkout_evidence_hash
    OR o.total_cents::bigint IS DISTINCT FROM r.committed_total_cents
    OR o.currency IS DISTINCT FROM r.committed_currency
    OR NOT public.store_checkout_mode_matches_v1(o.id,r.committed_payment_mode,o.payment_mode)
 THEN RAISE EXCEPTION 'checkout_evidence_changed'; END IF;
 RETURN jsonb_build_object('request_id',p_request_id,'order',to_jsonb(o),'created',false,'evidence_hash',evidence);
END $function$;

CREATE OR REPLACE FUNCTION public.recover_store_checkout_journey_v1(p_request_id uuid, p_actor uuid, p_secret_hash text, p_request_hash text, p_quote_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE proof jsonb; r public.store_checkout_creation_receipts%ROWTYPE; o public.orders%ROWTYPE; body text; disposition text:='recorded';
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_request_hash IS NOT NULL THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 -- Original RPC obtains actor/request/order locks and checks the exact proof scope.
 proof:=public.recover_store_checkout_creation_v1(p_request_id,p_actor,p_secret_hash,NULL,p_quote_hash);
 IF proof IS NULL THEN RETURN jsonb_build_object('proof',NULL,'disposition','recorded','body_text',NULL); END IF;
 IF proof->>'state' IS DISTINCT FROM 'ready' THEN RETURN jsonb_build_object('proof',proof,'disposition','recorded','body_text',NULL); END IF;
 SELECT * INTO r FROM public.store_checkout_creation_receipts WHERE request_id=p_request_id;
 SELECT * INTO o FROM public.orders WHERE id=r.order_id FOR UPDATE;
 IF NOT FOUND OR o.id::text IS DISTINCT FROM proof->>'order_id' OR NOT public.store_checkout_mode_matches_v1(o.id,r.committed_payment_mode,o.payment_mode) OR o.total_cents::bigint IS DISTINCT FROM r.committed_total_cents OR o.currency IS DISTINCT FROM r.committed_currency THEN RAISE EXCEPTION 'CHECKOUT_RESUME_ORDER_CHANGED'; END IF;
 -- Retirement does not cancel, delete, reactivate or pay any historical order.
 -- Closed unpaid is proven by the released reservation and absence of all payment attempts/ledger rows.
 IF o.status::text IN ('abandoned','cancelled','failed') AND o.reservation_released IS TRUE
    AND NOT EXISTS(SELECT 1 FROM public.store_payment_attempts a WHERE a.order_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id)
 THEN disposition:='closed_unpaid';
 ELSIF o.status::text IN ('paid','packed','shipped','delivered','refund_requested','refunded')
    AND EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.user_id IS NOT DISTINCT FROM o.user_id AND p.status::text IN ('succeeded','refunded') AND p.amount_cents=o.total_cents AND p.currency=o.currency AND nullif(btrim(p.provider_ref),'') IS NOT NULL)
 THEN disposition:='settled';
 ELSIF o.status::text='pending' AND o.reservation_released IS FALSE AND o.reservation_expires_at>clock_timestamp() AND o.commerce_quote->>'quote_hash'=p_quote_hash THEN
  SELECT s.body_text INTO body FROM public.store_checkout_resume_requests_v1 s WHERE s.request_id=p_request_id AND s.order_id=o.id AND s.expires_at>clock_timestamp() AND s.expires_at=o.reservation_expires_at AND encode(sha256(convert_to(s.body_text,'UTF8')),'hex')=r.request_hash;
  IF body IS NOT NULL THEN disposition:='resume'; END IF;
 END IF;
 RETURN jsonb_build_object('proof',proof,'disposition',disposition,'body_text',body);
END $function$;

CREATE OR REPLACE FUNCTION public.guard_commerce_quote()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _guest_link boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.commerce_quote IS NOT NULL THEN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'COMMERCE_ORDER_SERVER_ONLY'; END IF;
    _guest_link := OLD.user_id IS NULL AND NEW.user_id IS NOT NULL AND OLD.guest_email IS NOT NULL;
    IF NEW.commerce_quote IS DISTINCT FROM OLD.commerce_quote OR
       ROW(CASE WHEN _guest_link THEN OLD.user_id ELSE NEW.user_id END,
           NEW.guest_token, NEW.guest_email, CASE WHEN OLD.payment_mode='sandbox' AND NEW.payment_mode='live' AND OLD.status='pending' AND current_setting('ilwir.checkout_live_rebind',true)=OLD.id::text AND public.store_checkout_mode_matches_v1(OLD.id,'sandbox','live') THEN OLD.payment_mode ELSE NEW.payment_mode END, NEW.discount_code_id,
           NEW.subtotal_cents, NEW.total_cents, NEW.shipping_cents, NEW.currency,
           NEW.member_tier_snapshot, NEW.member_discount_pct, NEW.member_discount_cents,
           NEW.bundle_discount_cents, NEW.signup_discount_cents, NEW.signup_discount_pct,
           NEW.volume_discount_cents, NEW.reward_percent, NEW.reward_amount_cents,
           NEW.reward_free_shipping, NEW.reward_code, NEW.shipping_country)
       IS DISTINCT FROM
       ROW(OLD.user_id, OLD.guest_token, OLD.guest_email, OLD.payment_mode, OLD.discount_code_id,
           OLD.subtotal_cents, OLD.total_cents, OLD.shipping_cents, OLD.currency,
           OLD.member_tier_snapshot, OLD.member_discount_pct, OLD.member_discount_cents,
           OLD.bundle_discount_cents, OLD.signup_discount_cents, OLD.signup_discount_pct,
           OLD.volume_discount_cents, OLD.reward_percent, OLD.reward_amount_cents,
           OLD.reward_free_shipping, OLD.reward_code, OLD.shipping_country) THEN
      RAISE EXCEPTION 'COMMERCE_QUOTE_IMMUTABLE';
    END IF;
  ELSIF NEW.commerce_quote IS NOT NULL AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_SERVER_ONLY';
  END IF;
  RETURN NEW;
END $function$;


CREATE FUNCTION public.sync_store_checkout_live_mode_v1(p_order_id uuid,p_actor uuid,p_guest_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders%ROWTYPE; r public.store_checkout_creation_receipts%ROWTYPE; authority jsonb; revision integer; owner_key uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR NOT COALESCE((o.user_id IS NOT NULL AND o.user_id=p_actor AND p_guest_token IS NULL) OR (o.user_id IS NULL AND p_actor IS NULL AND p_guest_token IS NOT NULL AND o.guest_token=p_guest_token AND o.guest_expires_at>now()),false) THEN RAISE EXCEPTION 'order_not_found' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.store_checkout_creation_receipts WHERE order_id=o.id;
 IF NOT FOUND OR o.commerce_quote IS NULL OR NOT public.store_checkout_mode_matches_v1(o.id,r.committed_payment_mode,o.payment_mode) OR o.commerce_quote->>'quote_hash' IS DISTINCT FROM r.quote_hash OR o.total_cents::bigint IS DISTINCT FROM r.committed_total_cents OR o.currency IS DISTINCT FROM r.committed_currency THEN RAISE EXCEPTION 'checkout_evidence_changed'; END IF;
 revision:=CASE WHEN EXISTS(SELECT 1 FROM public.store_checkout_live_rebindings_v1 WHERE order_id=o.id) THEN 1 ELSE 0 END;
 -- The legacy live destination may have been seen outside the app. Never turn a live obligation into a test.
 IF o.payment_mode='sandbox' AND revision=0 AND o.status='pending' AND o.reservation_released IS FALSE AND o.reservation_expires_at>clock_timestamp() AND o.total_cents>0 THEN
  PERFORM 1 FROM public.hitpay_settings WHERE id=1 FOR SHARE;
  authority:=public.admin_payment_readiness_v2();
  owner_key:=coalesce(o.user_id,o.id);
  IF authority->>'mode'='live' AND authority->>'accepting_new_payments'='true' AND coalesce((authority->'accepting_domains')?'store',false)
   AND NOT EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM public.store_payment_attempts WHERE order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM public.store_manual_payment_evidence_v1 WHERE order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM public.order_entitlements WHERE order_id=o.id)
   AND NOT public.is_store_sandbox_simulation_v1(o.id)
   AND NOT EXISTS(SELECT 1 FROM public.store_checkout_upload_bindings_v1 WHERE order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='manual-payments' AND name LIKE owner_key::text||'/'||o.id::text||'-%')
  THEN
   IF public.store_checkout_original_evidence_hash_v1(o.id,r.committed_payment_mode) IS DISTINCT FROM r.checkout_evidence_hash THEN RAISE EXCEPTION 'checkout_evidence_changed'; END IF;
   INSERT INTO public.store_checkout_live_rebindings_v1(order_id) VALUES(o.id);
   PERFORM set_config('ilwir.checkout_live_rebind',o.id::text,true);
   UPDATE public.orders SET payment_mode='live' WHERE id=o.id RETURNING * INTO o;
   PERFORM set_config('ilwir.checkout_live_rebind','',true);
   INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after)
   VALUES(p_actor,'checkout_live_rebound','orders',o.id,jsonb_build_object('payment_mode','sandbox'),jsonb_build_object('payment_mode','live','payment_revision',1));
   revision:=1;
  END IF;
 END IF;
 RETURN jsonb_build_object('order_id',o.id,'payment_mode',o.payment_mode,'payment_revision',revision);
END $$;
REVOKE ALL ON FUNCTION public.sync_store_checkout_live_mode_v1(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_store_checkout_live_mode_v1(uuid,uuid,uuid) TO service_role;

CREATE FUNCTION public.assert_store_checkout_binding_v1(p_order_id uuid,p_mode text,p_revision integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders%ROWTYPE; revision integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
 revision:=CASE WHEN EXISTS(SELECT 1 FROM public.store_checkout_live_rebindings_v1 WHERE order_id=o.id) THEN 1 ELSE 0 END;
 IF p_mode IS DISTINCT FROM o.payment_mode OR p_revision IS DISTINCT FROM revision THEN RAISE EXCEPTION 'checkout_payment_binding_changed'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.assert_store_checkout_binding_v1(uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.register_store_checkout_upload_v1(p_order_id uuid,p_actor uuid,p_guest_token uuid,p_mode text,p_revision integer,p_path text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
 PERFORM public.assert_store_checkout_binding_v1(p_order_id,p_mode,p_revision);
 SELECT * INTO o FROM public.orders WHERE id=p_order_id;
 IF NOT COALESCE((o.user_id IS NOT NULL AND o.user_id=p_actor AND p_guest_token IS NULL) OR (o.user_id IS NULL AND p_actor IS NULL AND p_guest_token IS NOT NULL AND o.guest_token=p_guest_token AND o.guest_expires_at>now()),false)
 OR o.status<>'pending' OR o.reservation_released IS DISTINCT FROM false OR o.reservation_expires_at IS NULL OR o.reservation_expires_at<=now()
 OR p_path IS NULL OR p_path !~ ('^'||coalesce(o.user_id,o.id)::text||'/'||o.id::text||'-[0-9]{1,20}\.(png|jpe?g|heic|heif)$') THEN RAISE EXCEPTION 'receipt_upload_unavailable'; END IF;
 INSERT INTO public.store_checkout_upload_bindings_v1(order_id,path,payment_mode,payment_revision) VALUES(o.id,p_path,p_mode,p_revision);
END $$;
REVOKE ALL ON FUNCTION public.register_store_checkout_upload_v1(uuid,uuid,uuid,text,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.register_store_checkout_upload_v1(uuid,uuid,uuid,text,integer,text) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_store_manual_payment_v1(p_order_id uuid, p_actor uuid, p_guest_token uuid, p_rail text, p_path text, p_quote_hash text, p_allow_create boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE o public.orders%ROWTYPE; p public.payments%ROWTYPE; e public.store_manual_payment_evidence_v1%ROWTYPE; authority jsonb; ref text; owner_key uuid; l jsonb; product public.products%ROWTYPE; result jsonb;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 IF p_rail NOT IN ('whatsapp','duitnow') OR p_allow_create IS NULL THEN RAISE EXCEPTION 'invalid_manual_intent'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR NOT COALESCE((o.user_id IS NOT NULL AND o.user_id=p_actor AND p_guest_token IS NULL) OR (o.user_id IS NULL AND p_actor IS NULL AND p_guest_token IS NOT NULL AND o.guest_token=p_guest_token AND o.guest_expires_at>now()),false) THEN RAISE EXCEPTION 'order_not_found' USING ERRCODE='42501'; END IF;
 owner_key:=COALESCE(p_actor,o.id);
 IF p_rail='duitnow' THEN
   IF p_path IS NULL OR p_path !~ ('^'||owner_key::text||'/'||o.id::text||'-[0-9]{1,20}\.(png|jpe?g|heic|heif)$') THEN RAISE EXCEPTION 'invalid_receipt_path'; END IF;
   ref:=p_path;
 ELSE
   IF p_path IS NOT NULL THEN RAISE EXCEPTION 'invalid_receipt_path'; END IF;
   ref:='whatsapp:'||o.id::text;
 END IF;
 IF o.payment_mode NOT IN ('sandbox','live') OR coalesce(p_quote_hash,'') !~ '^[a-f0-9]{64}$' OR o.commerce_quote->>'quote_hash' IS DISTINCT FROM p_quote_hash
 OR o.commerce_quote->>'grand_total_cents' IS DISTINCT FROM o.total_cents::text OR o.commerce_quote->>'currency' IS DISTINCT FROM o.currency OR o.total_cents<=0
 OR EXISTS(SELECT 1 FROM public.order_entitlements WHERE order_id=o.id) THEN RAISE EXCEPTION 'order_quote_mismatch'; END IF;
 SELECT * INTO e FROM public.store_manual_payment_evidence_v1 WHERE order_id=o.id FOR UPDATE;
 IF FOUND THEN
   SELECT * INTO p FROM public.payments WHERE id=e.payment_id FOR UPDATE;
   IF NOT FOUND OR e.mode IS DISTINCT FROM o.payment_mode OR e.rail IS DISTINCT FROM p_rail OR e.quote_hash IS DISTINCT FROM p_quote_hash OR e.provider_ref IS DISTINCT FROM ref
   OR p.order_id IS DISTINCT FROM o.id OR p.user_id IS DISTINCT FROM o.user_id OR p.provider::text IS DISTINCT FROM p_rail OR p.provider_ref IS DISTINCT FROM ref
   OR p.amount_cents IS DISTINCT FROM o.total_cents OR p.currency IS DISTINCT FROM o.currency OR p.status::text NOT IN ('pending_review','succeeded')
   OR (p.status::text='pending_review' AND o.status::text<>'pending_review') OR (p.status::text='succeeded' AND e.approved_at IS NULL)
   OR EXISTS(SELECT 1 FROM public.store_payment_attempts WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id AND id<>p.id)
   THEN RAISE EXCEPTION 'payment_reconciliation_required'; END IF;
   RETURN jsonb_build_object('payment_id',p.id,'order_id',o.id,'actor_id',owner_key,'receipt_path',ref,'created',false,'payment_status',p.status::text,'order_status',o.status::text);
 END IF;
 IF NOT p_allow_create THEN RETURN jsonb_build_object('state','absent','order_id',o.id,'actor_id',owner_key); END IF;
 IF EXISTS(SELECT 1 FROM public.store_checkout_live_rebindings_v1 WHERE order_id=o.id) AND current_setting('ilwir.checkout_bound_action',true) IS DISTINCT FROM o.id::text THEN RAISE EXCEPTION 'checkout_payment_binding_changed'; END IF;
 IF o.status::text<>'pending' OR o.reservation_released IS DISTINCT FROM false OR o.reservation_expires_at IS NULL OR o.reservation_expires_at<=now() THEN RAISE EXCEPTION 'order_not_payable'; END IF;
 IF EXISTS(SELECT 1 FROM public.store_payment_attempts WHERE order_id=o.id) THEN RAISE EXCEPTION 'hitpay_attempt_exists'; END IF;
 IF EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id OR provider_ref=ref) OR public.is_store_sandbox_simulation_v1(o.id) THEN RAISE EXCEPTION 'payment_reconciliation_required'; END IF;
 PERFORM 1 FROM public.hitpay_settings WHERE id=1 FOR SHARE;
 PERFORM 1 FROM public.store_manual_mode_parity_v1 WHERE id=1 AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'manual_store_release_held'; END IF;
 authority:=public.admin_payment_readiness_v2();
 IF authority->>'mode' IS DISTINCT FROM o.payment_mode OR authority->>'accepting_new_payments' IS DISTINCT FROM 'true' OR NOT COALESCE((authority->'accepting_domains')?'store',false)
 OR authority->'ready'->>p_rail IS DISTINCT FROM 'true' OR authority->'domain_rules'->'store'->>p_rail IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'manual_rail_unavailable'; END IF;
 IF jsonb_typeof(o.commerce_quote->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(o.commerce_quote->'lines')=0 THEN RAISE EXCEPTION 'order_quote_mismatch'; END IF;
 FOR l IN SELECT value FROM jsonb_array_elements(o.commerce_quote->'lines') LOOP
   IF (l->>'unit_price_cents')::integer>0 THEN
     SELECT pr.* INTO product FROM public.products pr JOIN public.product_variants v ON v.product_id=pr.id
       WHERE pr.id=(l->>'product_id')::uuid AND v.id=(l->>'variant_id')::uuid FOR SHARE OF pr,v;
     IF NOT FOUND OR product.payment_rails->>p_rail IS DISTINCT FROM 'true' OR product.delivery_method='account_unlock' OR product.payment_policy='hitpay_only' OR l->>'delivery_method'='account_unlock' THEN RAISE EXCEPTION 'manual_rail_unavailable'; END IF;
   END IF;
 END LOOP;
 IF p_rail='duitnow' THEN
   PERFORM 1 FROM storage.objects WHERE bucket_id='manual-payments' AND name=ref AND (metadata->>'size')~'^[0-9]{1,12}$' AND (metadata->>'size')::bigint BETWEEN 1 AND 10485760 FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'receipt_object_missing'; END IF;
 END IF;
 IF o.payment_mode='sandbox' THEN INSERT INTO public.store_sandbox_simulations_v1(order_id) VALUES(o.id); END IF;
 INSERT INTO public.payments(user_id,order_id,provider,provider_ref,amount_cents,currency,status)
 VALUES(o.user_id,o.id,p_rail::public.payment_provider,ref,o.total_cents,o.currency,'pending_review') RETURNING * INTO p;
 INSERT INTO public.store_manual_payment_evidence_v1(order_id,payment_id,mode,rail,quote_hash,provider_ref) VALUES(o.id,p.id,o.payment_mode,p_rail,p_quote_hash,ref);
 UPDATE public.orders SET status='pending_review' WHERE id=o.id;
 INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after)
 VALUES(p_actor,CASE WHEN p_rail='duitnow' THEN 'duitnow_receipt_submitted' ELSE 'whatsapp_claim_submitted' END,'payments',p.id,jsonb_build_object('order_status','pending'),
 jsonb_build_object('order_id',o.id,'payment_status','pending_review','receipt_path',ref,'quote_hash',p_quote_hash,'mode',o.payment_mode));
 RETURN jsonb_build_object('payment_id',p.id,'order_id',o.id,'actor_id',owner_key,'receipt_path',ref,'created',true,'payment_status','pending_review','order_status','pending_review');
END $function$;

CREATE OR REPLACE FUNCTION public.begin_store_payment_attempt(_order_id uuid, _mode text, _quote_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE _order public.orders%ROWTYPE; _attempt public.store_payment_attempts%ROWTYPE; _authority jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'SERVER_ONLY'; END IF;
  IF _mode IS NULL OR _mode NOT IN ('sandbox','live') OR coalesce(_quote_hash,'') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'INVALID_MODE'; END IF;
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR _order.status <> 'pending' OR _order.reservation_expires_at IS NULL OR
     _order.reservation_expires_at <= now() OR _order.reservation_released IS DISTINCT FROM false OR
     (_order.user_id IS NULL AND (_order.guest_token IS NULL OR _order.guest_expires_at IS NULL OR _order.guest_expires_at <= now())) OR
     _order.payment_mode IS DISTINCT FROM _mode OR
     _order.commerce_quote IS NULL OR _order.commerce_quote->>'quote_hash' IS DISTINCT FROM _quote_hash OR
     _order.total_cents IS NULL OR _order.total_cents <= 0 OR _order.total_cents IS DISTINCT FROM (_order.commerce_quote->>'grand_total_cents')::int OR
     _order.currency IS DISTINCT FROM _order.commerce_quote->>'currency' THEN
    RAISE EXCEPTION 'ORDER_NOT_PAYABLE';
  END IF;
  IF EXISTS(SELECT 1 FROM public.store_checkout_live_rebindings_v1 WHERE order_id=_order_id) AND current_setting('ilwir.checkout_bound_action',true) IS DISTINCT FROM _order_id::text THEN RAISE EXCEPTION 'checkout_payment_binding_changed'; END IF;
  PERFORM 1 FROM public.hitpay_settings WHERE id=1 FOR SHARE;
  _authority := public.admin_payment_readiness_v2();
  IF _authority->>'mode' IS DISTINCT FROM _mode OR _authority->>'accepting_new_payments' IS DISTINCT FROM 'true'
     OR NOT COALESCE((_authority->'accepting_domains') ? 'store', false)
     OR _authority->'ready'->>'hitpay' IS DISTINCT FROM 'true'
     OR _authority->'domain_rules'->'store'->>'hitpay' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'STORE_PAYMENT_UNAVAILABLE';
  END IF;
  IF EXISTS (SELECT 1 FROM public.order_entitlements WHERE order_id=_order_id) THEN RAISE EXCEPTION 'STORE_PAYMENT_SCOPE_INVALID'; END IF;
  -- A mode switch never opens a second provider request for the same order.
  IF EXISTS (SELECT 1 FROM public.store_payment_attempts WHERE order_id = _order_id AND mode <> _mode) THEN
    RAISE EXCEPTION 'ORDER_PAYMENT_MODE_CHANGED';
  END IF;
  SELECT * INTO _attempt FROM public.store_payment_attempts WHERE order_id = _order_id AND mode = _mode FOR UPDATE;
  IF FOUND THEN
    IF _mode='sandbox' AND NOT public.is_store_sandbox_simulation_v1(_order_id) THEN RAISE EXCEPTION 'PAYMENT_RECONCILIATION_REQUIRED'; END IF;
    IF _attempt.quote_hash IS DISTINCT FROM _quote_hash
       OR _attempt.quote_hash IS DISTINCT FROM _order.commerce_quote->>'quote_hash' THEN
      RAISE EXCEPTION 'PAYMENT_RECONCILIATION_REQUIRED';
    END IF;
    IF _attempt.state = 'ready' THEN
      IF _attempt.payment_id IS NULL OR COALESCE(_attempt.provider_ref,'') = ''
         OR COALESCE(_attempt.url,'') = '' OR NOT EXISTS (
           SELECT 1 FROM public.payments p
            WHERE p.id = _attempt.payment_id AND p.order_id = _order_id
              AND p.provider::text = 'hitpay' AND p.provider_ref = _attempt.provider_ref
              AND p.user_id IS NOT DISTINCT FROM _order.user_id
              AND p.amount_cents = _order.total_cents AND p.currency = _order.currency
              AND p.status::text = 'pending'
         ) OR EXISTS (
           SELECT 1 FROM public.payments p WHERE p.order_id = _order_id AND p.id <> _attempt.payment_id
         ) THEN RAISE EXCEPTION 'PAYMENT_RECONCILIATION_REQUIRED'; END IF;
    ELSIF _attempt.state = 'creating' THEN
      IF _attempt.payment_id IS NOT NULL OR _attempt.provider_ref IS NOT NULL OR _attempt.url IS NOT NULL OR EXISTS (SELECT 1 FROM public.payments p WHERE p.order_id = _order_id)
        THEN RAISE EXCEPTION 'PAYMENT_RECONCILIATION_REQUIRED'; END IF;
    ELSE RAISE EXCEPTION 'PAYMENT_RECONCILIATION_REQUIRED';
    END IF;
    RETURN to_jsonb(_attempt) || jsonb_build_object('claimed', false);
  END IF;
  -- Never create a new provider request for unresolved historical money.
  IF EXISTS (SELECT 1 FROM public.payments p WHERE p.order_id = _order_id)
    THEN RAISE EXCEPTION 'PAYMENT_RECONCILIATION_REQUIRED'; END IF;
  INSERT INTO public.store_payment_attempts(order_id, mode, quote_hash) VALUES (_order_id, _mode, _quote_hash) RETURNING * INTO _attempt;
  IF _mode='sandbox' THEN
    INSERT INTO public.store_sandbox_simulations_v1(order_id) VALUES (_order_id);
  END IF;
  RETURN to_jsonb(_attempt) || jsonb_build_object('claimed', true);
END $function$;


CREATE FUNCTION public.claim_store_manual_payment_v2(p_order_id uuid,p_actor uuid,p_guest_token uuid,p_rail text,p_path text,p_quote_hash text,p_allow_create boolean,p_mode text,p_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF p_allow_create THEN
  PERFORM public.assert_store_checkout_binding_v1(p_order_id,p_mode,p_revision);
  IF p_rail='duitnow' AND NOT EXISTS(SELECT 1 FROM public.store_checkout_upload_bindings_v1 WHERE order_id=p_order_id AND path=p_path AND payment_mode=p_mode AND payment_revision=p_revision) THEN RAISE EXCEPTION 'receipt_upload_binding_changed'; END IF;
  PERFORM set_config('ilwir.checkout_bound_action',p_order_id::text,true);
 END IF;
 result:=public.claim_store_manual_payment_v1(p_order_id,p_actor,p_guest_token,p_rail,p_path,p_quote_hash,p_allow_create);
 PERFORM set_config('ilwir.checkout_bound_action','',true);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.claim_store_manual_payment_v2(uuid,uuid,uuid,text,text,text,boolean,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_store_manual_payment_v2(uuid,uuid,uuid,text,text,text,boolean,text,integer) TO service_role;

CREATE FUNCTION public.begin_store_payment_attempt_v2(p_order_id uuid,p_mode text,p_quote_hash text,p_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM public.assert_store_checkout_binding_v1(p_order_id,p_mode,p_revision);
 PERFORM set_config('ilwir.checkout_bound_action',p_order_id::text,true);
 result:=public.begin_store_payment_attempt(p_order_id,p_mode,p_quote_hash);
 PERFORM set_config('ilwir.checkout_bound_action','',true);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.begin_store_payment_attempt_v2(uuid,text,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_store_payment_attempt_v2(uuid,text,text,integer) TO service_role;
