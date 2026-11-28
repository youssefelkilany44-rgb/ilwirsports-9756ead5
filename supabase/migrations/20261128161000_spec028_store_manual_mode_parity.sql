-- R105: common Store checkout rails, isolated test manual-payment evidence.
-- Keep the R102 fallback until the matching app has been published and verified.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='45s';
DO $preflight$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.orders_decrement_stock_on_paid()')) IS DISTINCT FROM '1b5c489ccd21ce4edc2abefdbca74dc4' THEN RAISE EXCEPTION 'R105_PREIMAGE:orders_decrement_stock_on_paid'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.sync_public_payment_methods()')) IS DISTINCT FROM '48d651935c95b07fd2332cd2c4dc5315' THEN RAISE EXCEPTION 'R105_PREIMAGE:sync_public_payment_methods'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.get_public_payment_methods()')) IS DISTINCT FROM '370946c522165148baeefb80d4ed10d3' THEN RAISE EXCEPTION 'R105_PREIMAGE:get_public_payment_methods'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.admin_payment_readiness_v2()')) IS DISTINCT FROM 'be55b39790535072ea1d27c23a4bb2e1' THEN RAISE EXCEPTION 'R105_PREIMAGE:admin_payment_readiness_v2'; END IF;
END $preflight$;
CREATE TABLE public.store_manual_mode_parity_v1(id integer PRIMARY KEY CHECK(id=1),enabled boolean NOT NULL DEFAULT false);
INSERT INTO public.store_manual_mode_parity_v1 VALUES(1,false);
ALTER TABLE public.store_manual_mode_parity_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_manual_mode_parity_v1 FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.store_manual_payment_evidence_v1(
 order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
 payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE CASCADE,
 mode text NOT NULL CHECK(mode IN ('sandbox','live')),
 rail text NOT NULL CHECK(rail IN ('whatsapp','duitnow')),
 quote_hash text NOT NULL CHECK(quote_hash ~ '^[a-f0-9]{64}$'),
 provider_ref text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 approved_at timestamptz,
 approved_by uuid
);
ALTER TABLE public.store_manual_payment_evidence_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_manual_payment_evidence_v1 FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_payment_readiness_v2()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE control jsonb; configured boolean; ready boolean; accepting boolean; wa boolean; dn boolean; hp boolean;
BEGIN
  control:=public.admin_payment_configuration_authority_v2();
  IF control IS NULL THEN RETURN NULL; END IF;
  IF EXISTS(SELECT 1 FROM public.store_manual_mode_parity_v1 WHERE id=1 AND enabled) THEN
    hp:=COALESCE(control->'configured'->>'hitpay'='true',false);
    wa:=COALESCE(control->'configured'->>'whatsapp'='true',false);
    dn:=COALESCE(control->'configured'->>'duitnow'='true',false);
    configured:=hp; ready:=hp AND control->'enabled'->>'hitpay'='true';
    wa:=wa AND control->'enabled'->>'whatsapp'='true'; dn:=dn AND control->'enabled'->>'duitnow'='true';
    accepting:=COALESCE((ready AND control->'domain_rules'->'store'->>'hitpay'='true') OR (wa AND control->'domain_rules'->'store'->>'whatsapp'='true') OR (dn AND control->'domain_rules'->'store'->>'duitnow'='true'),false);
    RETURN (control-'control_plane_version') || jsonb_build_object('accepting_new_payments',accepting,'accepting_domains',CASE WHEN accepting THEN '["store"]'::jsonb ELSE '[]'::jsonb END);
  END IF;
  configured:=COALESCE(control->>'mode'='sandbox' AND control->'configured'->>'hitpay'='true' AND EXISTS(SELECT 1 FROM public.store_sandbox_release_v1 WHERE id=1 AND enabled),false);
  ready:=configured AND COALESCE(control->'enabled'->>'hitpay'='true',false);
  accepting:=ready AND COALESCE(control->'domain_rules'->'store'->>'hitpay'='true',false);
  RETURN (control-'control_plane_version') || jsonb_build_object(
    'configured',jsonb_build_object('hitpay',configured,'whatsapp',false,'duitnow',false),
    'ready',jsonb_build_object('hitpay',ready,'whatsapp',false,'duitnow',false),
    'accepting_new_payments',accepting,'accepting_domains',CASE WHEN accepting THEN '["store"]'::jsonb ELSE '[]'::jsonb END,
    'hitpay_evidence',CASE WHEN configured THEN control->'hitpay_evidence' ELSE NULL END);
END $function$;
CREATE OR REPLACE FUNCTION public.get_public_payment_methods()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  authority jsonb;
  projection public.public_payment_methods%ROWTYPE;
  accepting boolean;
  hitpay_ok boolean;
  whatsapp_ok boolean;
  duitnow_ok boolean;
BEGIN
  -- The projection is a same-transaction change hint, not payment authority.
  SELECT * INTO projection FROM public.public_payment_methods WHERE id = 1;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- SECURITY DEFINER permits only this public safe wrapper to consume the
  -- service-role-only runtime function. Its direct ACL must remain unchanged.
  authority := public.admin_payment_readiness_v2();
  IF authority IS NULL
     OR authority->>'authority_version' IS DISTINCT FROM 'payment-authority-v2'
     OR coalesce(authority->>'revision', '') !~ '^[a-f0-9]{32}$'
     OR jsonb_typeof(authority->'accepting_new_payments') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'enabled') IS DISTINCT FROM 'object'
     OR jsonb_typeof(authority->'ready') IS DISTINCT FROM 'object'
     OR jsonb_typeof(authority->'domain_rules') IS DISTINCT FROM 'object'
     OR jsonb_typeof(authority->'enabled'->'hitpay') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'enabled'->'whatsapp') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'enabled'->'duitnow') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'ready'->'hitpay') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'ready'->'whatsapp') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'ready'->'duitnow') IS DISTINCT FROM 'boolean'
  THEN RETURN NULL; END IF;

  -- Refuse a mixed snapshot after an incomplete publication update. We must
  -- never combine settings from one revision with readiness from another.
  IF projection.hitpay_enabled IS DISTINCT FROM (authority->'enabled'->>'hitpay')::boolean
     OR projection.whatsapp_enabled IS DISTINCT FROM (authority->'enabled'->>'whatsapp')::boolean
     OR projection.duitnow_enabled IS DISTINCT FROM (authority->'enabled'->>'duitnow')::boolean
     OR projection.domain_rules IS DISTINCT FROM authority->'domain_rules'
  THEN RETURN NULL; END IF;

  accepting := (authority->>'accepting_new_payments')::boolean;
  hitpay_ok := accepting AND (authority->'ready'->>'hitpay')::boolean;
  whatsapp_ok := accepting AND (authority->'ready'->>'whatsapp')::boolean;
  duitnow_ok := accepting AND (authority->'ready'->>'duitnow')::boolean;

  -- Readiness is sourced from runtime authority; the projection is only a Realtime invalidation hint.
  RETURN jsonb_build_object(
    'authority_version', 'payment-authority-v2',
    'accepting_new_payments', accepting,
    'accepting_domains', authority->'accepting_domains',
    'hitpay_enabled', (authority->'enabled'->>'hitpay')::boolean,
    'whatsapp_enabled', (authority->'enabled'->>'whatsapp')::boolean,
    'duitnow_enabled', (authority->'enabled'->>'duitnow')::boolean,
    'hitpay_ready', hitpay_ok,
    'whatsapp_ready', whatsapp_ok,
    'duitnow_ready', duitnow_ok,
    'hitpay_ready_until', CASE WHEN hitpay_ok AND authority->'hitpay_evidence'->>'source' = 'env'
      THEN authority->'hitpay_evidence'->>'expires_at' ELSE NULL END,
    'whatsapp_number', CASE WHEN whatsapp_ok AND authority->>'mode'='live' THEN projection.whatsapp_number ELSE NULL END,
    'duitnow_qr_image_url', CASE WHEN duitnow_ok AND authority->>'mode'='live' THEN projection.duitnow_qr_image_url ELSE NULL END,
    'duitnow_account_name', CASE WHEN duitnow_ok AND authority->>'mode'='live' THEN projection.duitnow_account_name ELSE NULL END,
    -- The customer never receives bank account digits, even after acceptance.
    'duitnow_account_number', CASE WHEN duitnow_ok AND authority->>'mode'='live'
      AND nullif(btrim(coalesce(projection.duitnow_account_number,'')), '') IS NOT NULL
      THEN '****' ELSE NULL END,
    'domain_rules', authority->'domain_rules',
    'updated_at', projection.updated_at
  );
END
$function$;
CREATE OR REPLACE FUNCTION public.sync_public_payment_methods()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_hitpay_ready boolean;
  v_duitnow_ready boolean;
  v_whatsapp_ready boolean;
BEGIN
  v_hitpay_ready := NEW.hitpay_enabled AND (
    NEW.mode = 'sandbox'
    OR (
      EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_api_key')
      AND EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_salt')
    )
  );

  v_duitnow_ready := NEW.duitnow_enabled
    AND nullif(btrim(coalesce(NEW.duitnow_qr_image_url, '')), '') IS NOT NULL
    AND NEW.duitnow_qr_verified_at IS NOT NULL
    AND nullif(btrim(coalesce(NEW.duitnow_account_name, '')), '') IS NOT NULL;

  v_whatsapp_ready := NEW.whatsapp_enabled
    AND length(regexp_replace(coalesce(NEW.whatsapp_number, ''), '\D', '', 'g')) BETWEEN 10 AND 15;

  INSERT INTO public.public_payment_methods (
    id,
    hitpay_enabled,
    whatsapp_enabled,
    duitnow_enabled,
    hitpay_ready,
    duitnow_ready,
    whatsapp_ready,
    whatsapp_number,
    duitnow_qr_image_url,
    duitnow_account_name,
    duitnow_account_number,
    domain_rules,
    updated_at
  )
  VALUES (
    1,
    NEW.hitpay_enabled,
    NEW.whatsapp_enabled,
    NEW.duitnow_enabled,
    v_hitpay_ready,
    v_duitnow_ready,
    v_whatsapp_ready,
    CASE WHEN NEW.mode='live' THEN NEW.whatsapp_number ELSE NULL END,
    CASE WHEN NEW.mode='live' THEN NEW.duitnow_qr_image_url ELSE NULL END,
    CASE WHEN NEW.mode='live' THEN NEW.duitnow_account_name ELSE NULL END,
    CASE WHEN NEW.mode='live' THEN NEW.duitnow_account_number ELSE NULL END,
    NEW.domain_rules,
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    hitpay_enabled = EXCLUDED.hitpay_enabled,
    whatsapp_enabled = EXCLUDED.whatsapp_enabled,
    duitnow_enabled = EXCLUDED.duitnow_enabled,
    hitpay_ready = EXCLUDED.hitpay_ready,
    duitnow_ready = EXCLUDED.duitnow_ready,
    whatsapp_ready = EXCLUDED.whatsapp_ready,
    whatsapp_number = EXCLUDED.whatsapp_number,
    duitnow_qr_image_url = EXCLUDED.duitnow_qr_image_url,
    duitnow_account_name = EXCLUDED.duitnow_account_name,
    duitnow_account_number = EXCLUDED.duitnow_account_number,
    domain_rules = EXCLUDED.domain_rules,
    updated_at = now();

  RETURN NEW;
END;
$function$;

-- The order lock is shared by every rail. A frozen quote cannot be converted
-- between payment environments, and a manual rail cannot race a provider request.
CREATE FUNCTION public.claim_store_manual_payment_v1(p_order_id uuid,p_actor uuid,p_guest_token uuid,p_rail text,p_path text,p_quote_hash text,p_allow_create boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.claim_store_manual_payment_v1(uuid,uuid,uuid,text,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_store_manual_payment_v1(uuid,uuid,uuid,text,text,text,boolean) TO service_role;

CREATE FUNCTION public.submit_store_duitnow_proof_v1(p_order_id uuid,p_actor uuid,p_path text,p_quote_hash text,p_allow_create boolean)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.claim_store_manual_payment_v1(p_order_id,p_actor,NULL,'duitnow',p_path,p_quote_hash,p_allow_create)
$$;
REVOKE ALL ON FUNCTION public.submit_store_duitnow_proof_v1(uuid,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_store_duitnow_proof_v1(uuid,uuid,text,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.orders_decrement_stock_on_paid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record;
BEGIN
  IF NEW.status='paid' AND OLD.status IS DISTINCT FROM 'paid' THEN
    IF OLD.commerce_quote IS NOT NULL AND (OLD.status NOT IN ('pending','pending_review') OR OLD.reservation_released OR
       OLD.reservation_expires_at IS NULL OR (OLD.status='pending' AND OLD.reservation_expires_at <= now())) THEN
      RAISE EXCEPTION 'PAYMENT_REQUIRES_RECONCILIATION';
    END IF;
    IF public.is_store_sandbox_simulation_v1(OLD.id) THEN
      IF OLD.payment_mode IS DISTINCT FROM 'sandbox' OR OLD.commerce_quote IS NULL OR NOT (EXISTS (
        SELECT 1 FROM public.store_payment_attempts a JOIN public.payments p ON p.id=a.payment_id
        WHERE a.order_id=OLD.id AND a.mode='sandbox' AND a.state='ready' AND a.quote_hash=OLD.commerce_quote->>'quote_hash'
          AND p.order_id=OLD.id AND p.provider::text='hitpay' AND p.provider_ref=a.provider_ref
          AND p.status::text='succeeded' AND p.amount_cents=OLD.total_cents AND p.currency=OLD.currency
      ) OR EXISTS(SELECT 1 FROM public.store_manual_payment_evidence_v1 e JOIN public.payments p ON p.id=e.payment_id WHERE e.order_id=OLD.id AND e.mode='sandbox' AND e.quote_hash=OLD.commerce_quote->>'quote_hash' AND e.approved_at IS NOT NULL AND p.order_id=OLD.id AND p.user_id IS NOT DISTINCT FROM OLD.user_id AND p.provider::text=e.rail AND p.provider_ref=e.provider_ref AND p.status::text='succeeded' AND p.amount_cents=OLD.total_cents AND p.currency=OLD.currency)) THEN RAISE EXCEPTION 'SANDBOX_PAYMENT_EVIDENCE_REQUIRED'; END IF;
      FOR r IN
        SELECT oi.variant_id,SUM(oi.quantity)::int AS quantity
        FROM public.order_items oi
        WHERE oi.order_id=OLD.id AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(OLD.commerce_quote->'lines') line
          WHERE line->>'variant_id'=oi.variant_id::text AND line->>'inventory_policy'='stock')
        GROUP BY oi.variant_id ORDER BY oi.variant_id
      LOOP
        UPDATE public.product_variants SET reserved=reserved-r.quantity
          WHERE id=r.variant_id AND reserved>=r.quantity;
        IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_RECONCILIATION_REQUIRED'; END IF;
      END LOOP;
      IF OLD.discount_code_id IS NOT NULL AND NOT COALESCE(OLD.discount_released,false) THEN
        PERFORM public.release_discount_code(OLD.discount_code_id);
        NEW.discount_released:=true;
      END IF;
      DELETE FROM public.commerce_welcome_claims WHERE order_id=OLD.id;
      NEW.reservation_released:=true;
      RETURN NEW;
    END IF;
    -- Legacy competition orders can have no merchandise or reservation. They
    -- retain their domain path; never consume merchandise twice on status replay.
    IF OLD.commerce_quote IS NULL AND OLD.status IN ('paid','packed','shipped','delivered','refund_requested','refunded') THEN RETURN NEW; END IF;
    FOR r IN
      SELECT oi.variant_id, SUM(oi.quantity)::int AS quantity
      FROM public.order_items oi JOIN public.product_variants v ON v.id=oi.variant_id
      JOIN public.products p ON p.id=v.product_id
      WHERE oi.order_id=NEW.id AND CASE WHEN OLD.commerce_quote IS NOT NULL THEN
        EXISTS (SELECT 1 FROM jsonb_array_elements(OLD.commerce_quote->'lines') line
          WHERE line->>'variant_id'=oi.variant_id::text AND line->>'inventory_policy'='stock')
        ELSE p.product_kind='physical' AND NOT COALESCE(p.preorder,false) END
      GROUP BY oi.variant_id ORDER BY oi.variant_id
    LOOP
      IF OLD.reservation_expires_at IS NOT NULL AND NOT COALESCE(OLD.reservation_released,false) THEN
        UPDATE public.product_variants SET stock=stock-r.quantity, reserved=reserved-r.quantity
          WHERE id=r.variant_id AND stock >= r.quantity AND reserved >= r.quantity;
      ELSE
        UPDATE public.product_variants SET stock=stock-r.quantity
          WHERE id=r.variant_id AND stock-reserved >= r.quantity;
      END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'STOCK_RECONCILIATION_REQUIRED'; END IF;
    END LOOP;
    NEW.reservation_released := true;
  END IF;
  RETURN NEW;
END $function$;

-- Single transaction: staff approval, payment CAS, and isolated order effects.
-- Only the server may invoke this function, and the admin's role is rechecked.
CREATE FUNCTION public.approve_store_manual_payment_v1(p_payment_id uuid,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders%ROWTYPE; p public.payments%ROWTYPE; e public.store_manual_payment_evidence_v1%ROWTYPE; oid uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN ('admin','super_admin')) THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 SELECT order_id INTO oid FROM public.payments WHERE id=p_payment_id;
 IF oid IS NULL THEN RAISE EXCEPTION 'payment_not_found'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=oid FOR UPDATE;
 SELECT * INTO e FROM public.store_manual_payment_evidence_v1 WHERE order_id=oid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'manual_payment_evidence_missing'; END IF;
 SELECT * INTO p FROM public.payments WHERE id=p_payment_id FOR UPDATE;
 IF NOT FOUND OR e.payment_id IS DISTINCT FROM p.id OR e.mode IS DISTINCT FROM o.payment_mode OR e.rail IS DISTINCT FROM p.provider::text OR e.provider_ref IS DISTINCT FROM p.provider_ref
 OR e.quote_hash IS DISTINCT FROM o.commerce_quote->>'quote_hash' OR p.order_id IS DISTINCT FROM o.id OR p.user_id IS DISTINCT FROM o.user_id
 OR p.amount_cents IS DISTINCT FROM o.total_cents OR p.currency IS DISTINCT FROM o.currency OR o.total_cents<=0
 OR (e.mode='sandbox') IS DISTINCT FROM public.is_store_sandbox_simulation_v1(o.id)
 OR EXISTS(SELECT 1 FROM public.store_payment_attempts WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id AND id<>p.id) THEN RAISE EXCEPTION 'manual_payment_evidence_invalid'; END IF;
 IF e.approved_at IS NOT NULL AND p.status::text='succeeded' AND o.status::text IN ('paid','packed','shipped','delivered') THEN RETURN jsonb_build_object('ok',true,'mode',e.mode,'created',false); END IF;
 IF e.approved_at IS NOT NULL OR p.status::text<>'pending_review' OR o.status::text<>'pending_review' OR o.reservation_released IS DISTINCT FROM false THEN RAISE EXCEPTION 'manual_payment_state_conflict'; END IF;
 UPDATE public.store_manual_payment_evidence_v1 SET approved_at=now(),approved_by=p_actor WHERE order_id=o.id;
 UPDATE public.payments SET status='succeeded' WHERE id=p.id;
 UPDATE public.orders SET status='paid',paid_at=now() WHERE id=o.id;
 INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after) VALUES(p_actor,'manual_payment_approved','payments',p.id,jsonb_build_object('status','pending_review'),jsonb_build_object('status','succeeded','mode',e.mode,'order_id',o.id));
 RETURN jsonb_build_object('ok',true,'mode',e.mode,'created',true);
END $$;
REVOKE ALL ON FUNCTION public.approve_store_manual_payment_v1(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.approve_store_manual_payment_v1(uuid,uuid) TO service_role;

-- Immutable proof bytes for Store orders; no change to session receipt paths.
CREATE POLICY r105_store_proof_immutable_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (NOT (bucket_id='manual-payments' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-[0-9]+\.(png|jpe?g|heic|heif)$'))
 WITH CHECK (NOT (bucket_id='manual-payments' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-[0-9]+\.(png|jpe?g|heic|heif)$'));
CREATE POLICY r105_store_proof_immutable_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
 USING (NOT (bucket_id='manual-payments' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-[0-9]+\.(png|jpe?g|heic|heif)$'));
-- Direct customer/admin client writes may not create quoted-order payment claims.
CREATE POLICY r105_quoted_payment_server_insert ON public.payments AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK (NOT EXISTS(SELECT 1 FROM public.orders WHERE id=payments.order_id AND commerce_quote IS NOT NULL));
CREATE POLICY r105_quoted_payment_server_update ON public.payments AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (NOT EXISTS(SELECT 1 FROM public.orders WHERE id=payments.order_id AND commerce_quote IS NOT NULL))
 WITH CHECK (NOT EXISTS(SELECT 1 FROM public.orders WHERE id=payments.order_id AND commerce_quote IS NOT NULL));
-- Keep the public Realtime row free of actual manual destinations in test mode.
UPDATE public.public_payment_methods SET whatsapp_number=NULL,duitnow_qr_image_url=NULL,duitnow_account_name=NULL,duitnow_account_number=NULL,updated_at=now()
 WHERE id=1 AND EXISTS(SELECT 1 FROM public.hitpay_settings WHERE id=1 AND mode='sandbox');
COMMIT;
