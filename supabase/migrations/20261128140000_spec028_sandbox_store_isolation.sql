-- R102: restore a scoped Sandbox Store payment path without exposing real effects.
-- Exact production preimages; release stays OFF until the matching app build and native QA are verified.
-- Control-plane configuration remains independent of transaction readiness.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $preflight$
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.admin_payment_readiness_v2()')) IS DISTINCT FROM 'd6944b06dc7cc9a9226ae6644952304d' THEN RAISE EXCEPTION 'R102_PREIMAGE:admin_payment_readiness_v2'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.get_public_payment_methods()')) IS DISTINCT FROM 'f76b3b4bf661a4b0fd2e9aecc27fc9bf' THEN RAISE EXCEPTION 'R102_PREIMAGE:get_public_payment_methods'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.begin_store_payment_attempt(uuid,text,text)')) IS DISTINCT FROM '927a7aedc59540f52cb1e626445bbadc' THEN RAISE EXCEPTION 'R102_PREIMAGE:begin_store_payment_attempt'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.complete_store_payment_attempt(uuid,text,uuid,text,text)')) IS DISTINCT FROM 'e0303dea981b7690c61172b4038f2b3d' THEN RAISE EXCEPTION 'R102_PREIMAGE:complete_store_payment_attempt'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.orders_decrement_stock_on_paid()')) IS DISTINCT FROM '8e07736d1403dc0de6ce9f7511604e6f' THEN RAISE EXCEPTION 'R102_PREIMAGE:orders_decrement_stock_on_paid'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.orders_post_status_to_support()')) IS DISTINCT FROM '7c6d862bac1edb2cae28fb4cfe750bf0' THEN RAISE EXCEPTION 'R102_PREIMAGE:orders_post_status_to_support'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.enqueue_store_paid_delivery()')) IS DISTINCT FROM '92dbb9efc85152f160bc9f298e8937d9' THEN RAISE EXCEPTION 'R102_PREIMAGE:enqueue_store_paid_delivery'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.spec037_update_gift_claim_state()')) IS DISTINCT FROM 'b03f548402115de99b317dbcc5627047' THEN RAISE EXCEPTION 'R102_PREIMAGE:spec037_update_gift_claim_state'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.activate_xp_boosts_for_order(uuid)')) IS DISTINCT FROM 'ccfd3925ce8d15b19e214b515e2d2af6' THEN RAISE EXCEPTION 'R102_PREIMAGE:activate_xp_boosts_for_order'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.grant_product_entitlements_for_order(uuid)')) IS DISTINCT FROM '79caeecaee14848fe0e260d037d930d1' THEN RAISE EXCEPTION 'R102_PREIMAGE:grant_product_entitlements_for_order'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.restock_order_items(uuid)')) IS DISTINCT FROM 'c674519e954a3bcc71fc8d289e048959' THEN RAISE EXCEPTION 'R102_PREIMAGE:restock_order_items'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.create_order_refund_reversal(uuid)')) IS DISTINCT FROM '774e4a5af742830c9499365ce7188847' THEN RAISE EXCEPTION 'R102_PREIMAGE:create_order_refund_reversal'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.finalize_commerce_quote(uuid,jsonb)')) IS DISTINCT FROM '12db44950b648dc615c661f51a74f55a' THEN RAISE EXCEPTION 'R102_PREIMAGE:finalize_commerce_quote'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.finalize_personalized_commerce_quote(uuid,jsonb)')) IS DISTINCT FROM 'f2d81aef1bc65c7c774b67e45ac2ec19' THEN RAISE EXCEPTION 'R102_PREIMAGE:finalize_personalized_commerce_quote'; END IF;
END
$preflight$;
CREATE TABLE public.store_sandbox_release_v1 (
  id integer PRIMARY KEY CHECK (id=1),
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.store_sandbox_release_v1(id,enabled) VALUES(1,false);
ALTER TABLE public.store_sandbox_release_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_sandbox_release_v1 FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.store_sandbox_simulations_v1 (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_sandbox_simulations_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_sandbox_simulations_v1 FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.is_store_sandbox_simulation_v1(_order_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.store_sandbox_simulations_v1 s WHERE s.order_id=_order_id)
$$;
REVOKE ALL ON FUNCTION public.is_store_sandbox_simulation_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.is_store_sandbox_simulation_v1(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_payment_readiness_v2() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE control jsonb; configured boolean; ready boolean; accepting boolean;
BEGIN
  control:=public.admin_payment_configuration_authority_v2();
  IF control IS NULL THEN RETURN NULL; END IF;
  configured:=COALESCE(control->>'mode'='sandbox' AND control->'configured'->>'hitpay'='true' AND EXISTS(SELECT 1 FROM public.store_sandbox_release_v1 WHERE id=1 AND enabled),false);
  ready:=configured AND COALESCE(control->'enabled'->>'hitpay'='true',false);
  accepting:=ready AND COALESCE(control->'domain_rules'->'store'->>'hitpay'='true',false);
  RETURN (control-'control_plane_version') || jsonb_build_object(
    'configured',jsonb_build_object('hitpay',configured,'whatsapp',false,'duitnow',false),
    'ready',jsonb_build_object('hitpay',ready,'whatsapp',false,'duitnow',false),
    'accepting_new_payments',accepting,'accepting_domains',CASE WHEN accepting THEN '["store"]'::jsonb ELSE '[]'::jsonb END,
    'hitpay_evidence',CASE WHEN configured THEN control->'hitpay_evidence' ELSE NULL END);
END $$;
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
    'whatsapp_number', CASE WHEN whatsapp_ok THEN projection.whatsapp_number ELSE NULL END,
    'duitnow_qr_image_url', CASE WHEN duitnow_ok THEN projection.duitnow_qr_image_url ELSE NULL END,
    'duitnow_account_name', CASE WHEN duitnow_ok THEN projection.duitnow_account_name ELSE NULL END,
    -- The customer never receives bank account digits, even after acceptance.
    'duitnow_account_number', CASE WHEN duitnow_ok
      AND nullif(btrim(coalesce(projection.duitnow_account_number,'')), '') IS NOT NULL
      THEN '****' ELSE NULL END,
    'domain_rules', authority->'domain_rules',
    'updated_at', projection.updated_at
  );
END
$function$;
CREATE OR REPLACE FUNCTION public.begin_store_payment_attempt(_order_id uuid, _mode text, _quote_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.begin_store_payment_attempt(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_store_payment_attempt(uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.complete_store_payment_attempt(_order_id uuid, _mode text, _attempt_token uuid, _provider_ref text, _url text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE _order public.orders%ROWTYPE; _attempt public.store_payment_attempts%ROWTYPE; _payment_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'SERVER_ONLY'; END IF;
  IF _mode IS NULL OR _mode NOT IN ('sandbox','live') OR _attempt_token IS NULL THEN RAISE EXCEPTION 'INVALID_PAYMENT_ATTEMPT'; END IF;
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_PAYMENT_ATTEMPT'; END IF;
  SELECT * INTO _attempt FROM public.store_payment_attempts WHERE order_id = _order_id AND mode = _mode FOR UPDATE;
  IF NOT FOUND OR _attempt.attempt_token IS DISTINCT FROM _attempt_token OR _order.commerce_quote IS NULL OR
     _order.payment_mode IS DISTINCT FROM _mode OR
     coalesce(_attempt.quote_hash,'') !~ '^[a-f0-9]{64}$' OR
     _attempt.quote_hash IS DISTINCT FROM _order.commerce_quote->>'quote_hash' OR
     _order.total_cents IS NULL OR _order.total_cents<=0 OR
     _order.total_cents IS DISTINCT FROM (_order.commerce_quote->>'grand_total_cents')::int OR
     _order.currency IS NULL OR _order.currency IS DISTINCT FROM _order.commerce_quote->>'currency' OR
     COALESCE(_provider_ref,'') = '' OR COALESCE(_url,'') !~ '^https://' THEN RAISE EXCEPTION 'INVALID_PAYMENT_ATTEMPT'; END IF;
  IF EXISTS (SELECT 1 FROM public.store_payment_attempts a WHERE a.order_id=_order_id AND a.mode<>_mode)
    THEN RAISE EXCEPTION 'PAYMENT_RECONCILIATION_REQUIRED'; END IF;
  IF _attempt.state = 'ready' THEN
    IF _attempt.provider_ref IS DISTINCT FROM _provider_ref OR _attempt.url IS DISTINCT FROM _url THEN RAISE EXCEPTION 'PAYMENT_ATTEMPT_IMMUTABLE'; END IF;
    IF _attempt.payment_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.payments p WHERE p.id=_attempt.payment_id AND p.order_id=_order_id
        AND p.provider::text='hitpay' AND p.provider_ref=_attempt.provider_ref
        AND p.user_id IS NOT DISTINCT FROM _order.user_id AND p.amount_cents=_order.total_cents
        AND p.currency=_order.currency
    ) OR EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=_order_id AND p.id<>_attempt.payment_id)
    THEN RAISE EXCEPTION 'PAYMENT_RECONCILIATION_REQUIRED'; END IF;
    RETURN _attempt.payment_id;
  END IF;
  IF _attempt.state IS DISTINCT FROM 'creating' OR _attempt.payment_id IS NOT NULL
    OR _attempt.provider_ref IS NOT NULL OR _attempt.url IS NOT NULL
    OR EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=_order_id)
    THEN RAISE EXCEPTION 'PAYMENT_RECONCILIATION_REQUIRED'; END IF;
  -- Even if the order expired during the provider round trip, preserve its ledger.
  -- The caller must still re-check payability before returning the URL.
  INSERT INTO public.payments(order_id, user_id, provider, provider_ref, amount_cents, currency, status)
    VALUES (_order_id, _order.user_id, 'hitpay', _provider_ref,
      (_order.commerce_quote->>'grand_total_cents')::int, _order.commerce_quote->>'currency', 'pending')
    RETURNING id INTO _payment_id;
  UPDATE public.store_payment_attempts SET state='ready', provider_ref=_provider_ref, url=_url,
    payment_id=_payment_id, updated_at=now() WHERE order_id=_order_id AND mode=_mode;
  RETURN _payment_id;
END $$;
REVOKE ALL ON FUNCTION public.complete_store_payment_attempt(uuid,text,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_store_payment_attempt(uuid,text,uuid,text,text) TO service_role;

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
      IF OLD.payment_mode IS DISTINCT FROM 'sandbox' OR OLD.commerce_quote IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.store_payment_attempts a JOIN public.payments p ON p.id=a.payment_id
        WHERE a.order_id=OLD.id AND a.mode='sandbox' AND a.state='ready' AND a.quote_hash=OLD.commerce_quote->>'quote_hash'
          AND p.order_id=OLD.id AND p.provider::text='hitpay' AND p.provider_ref=a.provider_ref
          AND p.status::text='succeeded' AND p.amount_cents=OLD.total_cents AND p.currency=OLD.currency
      ) THEN RAISE EXCEPTION 'SANDBOX_PAYMENT_EVIDENCE_REQUIRED'; END IF;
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
CREATE OR REPLACE FUNCTION public.orders_post_status_to_support()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_body text;
BEGIN
  IF public.is_store_sandbox_simulation_v1(NEW.id) THEN RETURN NEW; END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.user_id IS NOT NULL THEN
    v_body := CASE NEW.status::text
      WHEN 'paid' THEN 'payment confirmed'
      WHEN 'pending_review' THEN 'receipt received - pending review'
      WHEN 'packed' THEN 'packed and ready to ship'
      WHEN 'shipped' THEN 'shipped'
      WHEN 'delivered' THEN 'delivered'
      WHEN 'cancelled' THEN 'cancelled'
      WHEN 'refunded' THEN 'refunded'
      ELSE 'status updated to ' || NEW.status::text
    END;

    BEGIN
      PERFORM public.post_order_support_message(NEW.user_id, NEW.id, v_body);
    EXCEPTION WHEN OTHERS THEN
      -- Never propagate. A customer who paid keeps their paid order even if the
      -- notification path is broken. The warning lands in the Postgres log, so a
      -- failure here is still a visible one.
      RAISE WARNING '[orders] support notification failed for order %: % (SQLSTATE %)',
        NEW.id, SQLERRM, SQLSTATE;
    END;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.enqueue_store_paid_delivery()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF public.is_store_sandbox_simulation_v1(NEW.id) THEN RETURN NEW; END IF;
  IF NEW.status::text <> 'paid' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status::text = 'paid' THEN RETURN NEW; END IF;
  END IF;
  -- orders is shared with sports entry fees. Only a complete, server-priced
  -- Store quote identifies an order eligible for Store delivery messages.
  IF jsonb_typeof(NEW.commerce_quote) IS DISTINCT FROM 'object'
     OR COALESCE(NEW.commerce_quote->>'quote_hash', '') !~ '^[a-f0-9]{64}$'
     OR NEW.commerce_quote->>'grand_total_cents' IS DISTINCT FROM NEW.total_cents::text
     OR NEW.commerce_quote->>'currency' IS DISTINCT FROM NEW.currency THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.store_paid_delivery_jobs(order_id, kind, recipient_user_id)
    SELECT NEW.id, 'merchant_email', staff.user_id
      FROM (SELECT DISTINCT user_id FROM public.user_roles
            WHERE role IN ('admin', 'super_admin')) staff
    ON CONFLICT (order_id, kind, recipient_user_id) DO NOTHING;
  INSERT INTO public.store_paid_delivery_jobs(order_id, kind)
    VALUES (NEW.id, 'buyer_receipt')
    ON CONFLICT (order_id) WHERE kind = 'buyer_receipt' DO NOTHING;
  RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.activate_xp_boosts_for_order(_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid;
  v_row RECORD;
  v_mult numeric;
  v_hours numeric;
  v_existing_expiry timestamptz;
  v_new_expiry timestamptz;
BEGIN
  IF public.is_store_sandbox_simulation_v1(_order_id) THEN RETURN; END IF;
  -- Idempotency: skip if already activated for this order.
  IF EXISTS (SELECT 1 FROM public.xp_boosts WHERE order_id = _order_id) THEN
    RETURN;
  END IF;

  SELECT user_id INTO v_user_id FROM public.orders WHERE id = _order_id;
  IF v_user_id IS NULL THEN
    RETURN;
  END IF;

  FOR v_row IN
    SELECT
      oi.quantity,
      p.metadata,
      COALESCE(p.product_kind, 'physical') AS product_kind
    FROM public.order_items oi
    JOIN public.product_variants pv ON pv.id = oi.variant_id
    JOIN public.products p ON p.id = pv.product_id
    WHERE oi.order_id = _order_id
      AND COALESCE(p.product_kind, 'physical') = 'power_up'
  LOOP
    v_mult := NULLIF(v_row.metadata->'power_up'->>'multiplier', '')::numeric;
    v_hours := NULLIF(v_row.metadata->'power_up'->>'duration_hours', '')::numeric;
    IF v_mult IS NULL OR v_mult < 1 OR v_hours IS NULL OR v_hours <= 0 THEN
      CONTINUE;
    END IF;

    -- One boost row per (user, multiplier). Stacking extends expiry per unit
    -- purchased; never multiplies the multiplier.
    SELECT expires_at INTO v_existing_expiry
    FROM public.xp_boosts
    WHERE user_id = v_user_id
      AND multiplier = v_mult
      AND expires_at > now()
    ORDER BY expires_at DESC
    LIMIT 1;

    v_new_expiry := COALESCE(v_existing_expiry, now())
                    + make_interval(secs => v_row.quantity * v_hours * 3600);

    IF v_existing_expiry IS NOT NULL THEN
      UPDATE public.xp_boosts
      SET expires_at = v_new_expiry, order_id = _order_id
      WHERE user_id = v_user_id
        AND multiplier = v_mult
        AND expires_at = v_existing_expiry;
    ELSE
      INSERT INTO public.xp_boosts (user_id, multiplier, expires_at, source, order_id)
      VALUES (v_user_id, v_mult, v_new_expiry, 'store', _order_id);
    END IF;
  END LOOP;
END;
$function$;
CREATE OR REPLACE FUNCTION public.grant_product_entitlements_for_order(_order_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  _user_id uuid;
  _email_hash text;
  _row RECORD;
  _ent_id uuid;
  _ent_status text;
  _ent_order_id uuid;
  _ent_product_id uuid;
  _allocated integer;
  _new_allocated integer;
  _granted integer := 0;
BEGIN
  IF public.is_store_sandbox_simulation_v1(_order_id) THEN RETURN 0; END IF;
  -- The paid transition and refund paths already lock the order first. Lock it
  -- before the entitlement and pool on retries too, then read the item quantity.
  SELECT o.user_id,
         CASE
           WHEN o.user_id IS NULL AND o.guest_email IS NOT NULL
             THEN encode(sha256(convert_to(lower(btrim(o.guest_email)), 'UTF8')), 'hex')
           ELSE NULL
         END
    INTO _user_id, _email_hash
    FROM public.orders o
   WHERE o.id = _order_id
     AND o.status IN ('paid', 'packed', 'shipped', 'delivered')
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  FOR _row IN
    SELECT oi.id AS order_item_id, oi.quantity,
           pv.product_id,
           coalesce(p.metadata->>'digital_type', '') AS digital_type
      FROM public.order_items oi
      JOIN public.product_variants pv ON pv.id = oi.variant_id
      JOIN public.products p ON p.id = pv.product_id
     WHERE oi.order_id = _order_id
       AND (
         COALESCE(
           p.delivery_method,
           CASE WHEN p.product_kind = 'digital_download' THEN 'download' ELSE 'shipping' END
         ) = 'download'
         OR coalesce(p.metadata->>'digital_type', '') = 'license_code'
       )
     ORDER BY oi.id
  LOOP
    IF _row.digital_type = 'license_code' THEN
      -- Recounting after a competing transaction needs a fresh snapshot.
      IF current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'LICENSE_ALLOCATION_READ_COMMITTED_REQUIRED' USING ERRCODE = '25000';
      END IF;
      IF _row.quantity IS NULL OR _row.quantity <= 0 THEN
        RAISE EXCEPTION 'LICENSE_QUANTITY_UNAVAILABLE' USING ERRCODE = '22023';
      END IF;
    END IF;

    _ent_id := NULL;
    INSERT INTO public.product_entitlements
      (product_id, order_id, order_item_id, user_id, email_hash, status, downloads_used)
    VALUES
      (_row.product_id, _order_id, _row.order_item_id, _user_id, _email_hash, 'active', 0)
    ON CONFLICT (order_item_id) DO NOTHING
    RETURNING id INTO _ent_id;

    IF _ent_id IS NOT NULL THEN
      _granted := _granted + 1;
    END IF;

    IF _row.digital_type = 'license_code' THEN
      SELECT pe.id, pe.status, pe.order_id, pe.product_id
        INTO _ent_id, _ent_status, _ent_order_id, _ent_product_id
        FROM public.product_entitlements pe
       WHERE pe.order_item_id = _row.order_item_id
       FOR UPDATE;

      IF NOT FOUND OR _ent_order_id IS DISTINCT FROM _order_id
         OR _ent_product_id IS DISTINCT FROM _row.product_id THEN
        RAISE EXCEPTION 'LICENSE_ENTITLEMENT_BINDING_INVALID' USING ERRCODE = '23514';
      END IF;
      IF _ent_status = 'revoked' THEN
        CONTINUE;
      END IF;

      SELECT count(*)::integer INTO _allocated
        FROM public.product_license_codes plc
       WHERE plc.entitlement_id = _ent_id AND plc.status = 'assigned';

      IF _allocated > _row.quantity OR EXISTS (
        SELECT 1 FROM public.product_license_codes plc
         WHERE plc.entitlement_id = _ent_id AND plc.status = 'assigned'
           AND plc.product_id IS DISTINCT FROM _row.product_id
      ) THEN
        RAISE EXCEPTION 'LICENSE_ALLOCATION_CONFLICT' USING ERRCODE = '23514';
      END IF;

      WITH available AS (
        SELECT plc.id
          FROM public.product_license_codes plc
         WHERE plc.product_id = _row.product_id AND plc.status = 'available'
         ORDER BY plc.created_at, plc.id
         LIMIT (_row.quantity - _allocated)
         FOR UPDATE SKIP LOCKED
      )
      UPDATE public.product_license_codes plc
         SET status = 'assigned', entitlement_id = _ent_id, assigned_at = now()
        FROM available
       WHERE plc.id = available.id AND plc.status = 'available';
      GET DIAGNOSTICS _new_allocated = ROW_COUNT;
      _allocated := _allocated + _new_allocated;

      UPDATE public.product_entitlements
         SET status = CASE WHEN _allocated = _row.quantity THEN 'active' ELSE 'awaiting_code' END
       WHERE id = _ent_id
         AND status IS DISTINCT FROM CASE WHEN _allocated = _row.quantity THEN 'active' ELSE 'awaiting_code' END;
    END IF;
  END LOOP;

  RETURN _granted;
END;
$function$;
CREATE OR REPLACE FUNCTION public.restock_order_items(_order_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE _order public.orders%ROWTYPE; _item record; _line jsonb; _reason text;
  _restored integer := 0; _deltas jsonb := '{}'::jsonb; _delta record;
BEGIN
  IF public.is_store_sandbox_simulation_v1(_order_id) THEN RETURN 0; END IF;
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF coalesce(_order.stock_restored,false) THEN RETURN 0; END IF;
  PERFORM 1 FROM public.order_items WHERE order_id = _order_id ORDER BY id FOR UPDATE;
  -- Lines already dispositioned by an earlier call are final (the manufacturing
  -- guard makes restock_disposition write-once); only undecided lines remain.
  FOR _item IN SELECT oi.*, p.product_kind, p.preorder, pv.stock
    FROM public.order_items oi JOIN public.product_variants pv ON pv.id = oi.variant_id
    JOIN public.products p ON p.id = pv.product_id
    WHERE oi.order_id = _order_id AND oi.restock_disposition IS NULL ORDER BY oi.id
  LOOP
    _reason := NULL;
    SELECT line INTO _line FROM jsonb_array_elements(_order.commerce_quote->'lines') line
      WHERE line->>'variant_id' = _item.variant_id::text
        AND coalesce(line->>'line_key','') = _item.line_key;
    IF _line IS NOT NULL THEN
      IF _line->>'inventory_policy' IS DISTINCT FROM 'stock' THEN _reason := 'not_stock_backed'; END IF;
      IF nullif(_line->'customization','null'::jsonb) IS DISTINCT FROM _item.customer_input_snapshot OR
         (_line->>'quantity')::integer IS DISTINCT FROM _item.quantity OR
         (_line->>'unit_price_cents')::integer IS DISTINCT FROM _item.unit_price_cents THEN
        _reason := 'snapshot_mismatch';
      END IF;
    ELSIF _item.customer_input_snapshot IS NOT NULL THEN _reason := 'snapshot_missing';
    ELSIF _order.commerce_quote IS NOT NULL THEN _reason := 'snapshot_missing';
    ELSIF coalesce(_item.preorder,false) OR coalesce(_item.product_kind,'') <> 'physical' THEN _reason := 'not_stock_backed';
    END IF;
    IF _item.stock IS NULL THEN _reason := 'unlimited_stock'; END IF;
    -- SQL-02: fail closed only for personalized lines. Plain stock lines keep
    -- the 20260923 restock behaviour and never need a blank inspection.
    IF _item.customer_input_snapshot IS NOT NULL THEN
      IF _item.printing_started_at IS NOT NULL THEN _reason := 'printing_started';
      ELSIF NOT _item.manufacturing_tracked OR
        _item.customer_input_snapshot->>'restock_policy' IS DISTINCT FROM 'blank_only_v1' THEN
        _reason := 'manufacturing_unknown';
      ELSIF _item.blank_inspected_at IS NULL OR _item.blank_inspected_by IS NULL THEN
        _reason := 'inspection_required';
      END IF;
    END IF;
    IF _reason IS NULL THEN
      _deltas := jsonb_set(_deltas, ARRAY[_item.variant_id::text],
        to_jsonb(coalesce((_deltas->>_item.variant_id::text)::integer,0) + _item.quantity));
      _restored := _restored + 1;
    END IF;
    UPDATE public.order_items SET restock_disposition = coalesce(_reason,'restored') WHERE id = _item.id;
  END LOOP;
  -- Separate commercial lines share one physical delta, acquired in SKU order.
  FOR _delta IN SELECT key,value::integer AS quantity FROM jsonb_each_text(_deltas) ORDER BY key LOOP
    UPDATE public.product_variants SET stock = stock + _delta.quantity
      WHERE id = _delta.key::uuid AND stock IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'RESTOCK_VARIANT_CHANGED'; END IF;
  END LOOP;
  -- MONEY-07: an uninspected personalized blank must not latch the order as
  -- restored; the latch stays open so the held units are never silently lost.
  UPDATE public.orders SET stock_restored = true WHERE id = _order_id
    AND NOT EXISTS (SELECT 1 FROM public.order_items
      WHERE order_id = _order_id AND restock_disposition = 'inspection_required');
  RETURN _restored;
END $function$;
CREATE OR REPLACE FUNCTION public.create_order_refund_reversal(_order_id uuid)
 RETURNS TABLE(id uuid, was_created boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_orig public.orders%ROWTYPE;
  v_existing uuid;
  v_new_id uuid;
  v_org uuid;
BEGIN
  IF public.is_store_sandbox_simulation_v1(_order_id) THEN RETURN QUERY SELECT NULL::uuid,false; RETURN; END IF;
  SELECT o.* INTO v_orig FROM public.orders o WHERE o.id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order % not found', _order_id;
  END IF;

  IF COALESCE(v_orig.commission_cents, 0) = 0
     AND COALESCE(v_orig.net_to_organizer_cents, 0) = 0 THEN
    -- Nothing to reverse (platform-organized or zero-commission order).
    RETURN QUERY SELECT NULL::uuid, false;
    RETURN;
  END IF;

  SELECT o.id INTO v_existing
  FROM public.orders o
  WHERE o.refund_of_order_id = _order_id
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN QUERY SELECT v_existing, false;
    RETURN;
  END IF;

  INSERT INTO public.orders (
    user_id, status, total_cents, currency, notes,
    organizer_user_id, commission_rate_bps_snapshot,
    commission_cents, net_to_organizer_cents,
    refund_of_order_id
  )
  VALUES (
    v_orig.user_id, 'refunded',
    -COALESCE(v_orig.total_cents, 0), v_orig.currency,
    'refund_reversal:' || _order_id::text,
    v_orig.organizer_user_id, v_orig.commission_rate_bps_snapshot,
    -COALESCE(v_orig.commission_cents, 0),
    -COALESCE(v_orig.net_to_organizer_cents, 0),
    _order_id
  )
  RETURNING orders.id INTO v_new_id;

  v_org := v_orig.organizer_user_id;
  IF v_org IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (
      v_org, 'payout.refund',
      'Entry refunded',
      'An entry was refunded. ' ||
        to_char((COALESCE(v_orig.net_to_organizer_cents,0)::numeric / 100), 'FM999990.00') ||
        ' will be deducted from your next payout.',
      jsonb_build_object(
        'order_id', _order_id,
        'reversal_order_id', v_new_id,
        'amount_cents_reversed', -COALESCE(v_orig.net_to_organizer_cents, 0)
      )
    );
  END IF;

  RETURN QUERY SELECT v_new_id, true;
END;
$function$;
CREATE OR REPLACE FUNCTION public.spec037_update_gift_claim_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_store_sandbox_simulation_v1(NEW.id) AND NEW.reservation_released THEN
    UPDATE public.store_gwp_claims SET state='released',updated_at=now() WHERE order_id=NEW.id AND state<>'released';
    RETURN NEW;
  END IF;
  IF old.status IS NOT DISTINCT FROM new.status AND
     old.reservation_released IS NOT DISTINCT FROM new.reservation_released
  THEN RETURN new; END IF;
  UPDATE public.store_gwp_claims
    SET state = CASE
      -- Stock consumption on payment also sets reservation_released=true.
      -- Paid, fulfilled or refunded gifts MUST continue to consume campaign
      -- caps; never free paid entitlements simply because stock was deducted.
      WHEN new.status IN ('paid','packed','shipped','delivered','refund_requested','refunded')
      THEN 'committed'
      -- 'expired' is NOT a value of public.order_status; abandoned is.
      WHEN new.status IN ('failed','cancelled','abandoned') OR new.reservation_released
      THEN 'released'
      ELSE state END,
      updated_at = now()
    WHERE order_id = new.id AND state <> 'released';
  RETURN new;
END;
$function$;
CREATE OR REPLACE FUNCTION public.finalize_commerce_quote(_order_id uuid, _quote jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    IF EXISTS (SELECT 1 FROM public.orders WHERE user_id = _order.user_id AND id <> _order_id
      AND status IN ('paid', 'packed', 'shipped', 'delivered', 'refund_requested', 'refunded') AND NOT public.is_store_sandbox_simulation_v1(id)) THEN
      RAISE EXCEPTION 'COMMERCE_WELCOME_ALREADY_USED';
    END IF;
    INSERT INTO public.commerce_welcome_claims(user_id, order_id) VALUES (_order.user_id, _order_id);
  END IF;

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
    discount_code_id = _promo_id, reward_code = _quote->'promotion'->>'code',
    updated_at = now()
  WHERE id = _order_id;
  RETURN _quote;
END $function$;
CREATE OR REPLACE FUNCTION public.finalize_personalized_commerce_quote(_order_id uuid, _quote jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    if exists (select 1 from public.orders where user_id = _order.user_id and id <> _order_id
      and status in ('paid', 'packed', 'shipped', 'delivered', 'refund_requested', 'refunded') AND NOT public.is_store_sandbox_simulation_v1(id)) THEN
      raise exception 'COMMERCE_WELCOME_ALREADY_USED';
    end if;
    insert into public.commerce_welcome_claims(user_id, order_id)
      values (_order.user_id, _order_id);
  end if;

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
    discount_code_id = _promo_id, reward_code = _quote->'promotion'->>'code',
    updated_at = now()
    where id = _order_id;
  return _quote;
end;
$function$;
-- Retain the installed historical eligibility rule; isolated test orders do not use up a customer's welcome benefit.
CREATE VIEW public.store_sandbox_welcome_blocking_orders_v1 WITH (security_invoker=true) AS
 SELECT id,user_id FROM public.orders o WHERE o.status IN ('paid','packed','shipped','delivered','refund_requested','refunded')
   AND NOT public.is_store_sandbox_simulation_v1(o.id);
REVOKE ALL ON public.store_sandbox_welcome_blocking_orders_v1 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.store_sandbox_welcome_blocking_orders_v1 TO service_role;
CREATE FUNCTION public.guard_store_sandbox_fulfilment_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status::text IN ('packed','shipped','delivered','refund_requested','refunded')
    AND public.is_store_sandbox_simulation_v1(OLD.id) THEN RAISE EXCEPTION 'SANDBOX_ORDER_NOT_REAL_FULFILMENT'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_store_sandbox_fulfilment_v1() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_store_sandbox_fulfilment_v1 BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.guard_store_sandbox_fulfilment_v1();
DO $acl$
BEGIN
 IF has_function_privilege('anon','public.admin_payment_readiness_v2()','EXECUTE') OR has_function_privilege('authenticated','public.admin_payment_readiness_v2()','EXECUTE')
 OR has_function_privilege('anon','public.begin_store_payment_attempt(uuid,text,text)','EXECUTE') OR has_function_privilege('authenticated','public.begin_store_payment_attempt(uuid,text,text)','EXECUTE')
 OR has_function_privilege('anon','public.complete_store_payment_attempt(uuid,text,uuid,text,text)','EXECUTE') OR has_function_privilege('authenticated','public.complete_store_payment_attempt(uuid,text,uuid,text,text)','EXECUTE')
 OR has_table_privilege('authenticated','public.store_sandbox_release_v1','UPDATE') OR has_table_privilege('service_role','public.store_sandbox_release_v1','UPDATE') THEN RAISE EXCEPTION 'R102_ACL_REGRESSION'; END IF;
END $acl$;
COMMIT;
