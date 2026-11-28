-- R103: seamless order recovery and own-account change hints.
-- Keep immutable proof, exact original request replay and payment initiation separate.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $preflight$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.create_store_checkout_once_v1(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb)')) IS DISTINCT FROM 'dc50c6c484a2a532b8d9f7c774eff031'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.recover_store_checkout_creation_v1(uuid,uuid,text,text,text)')) IS DISTINCT FROM 'e0e90a009e34e845f4c3581963772d45'
 THEN RAISE EXCEPTION 'R103_CHECKOUT_PREIMAGE_CHANGED'; END IF;
END $preflight$;

-- Temporary exact request body, excluding the creation identity and guest secret.
-- Only the original proven actor/guest can retrieve it while the order remains payable.
CREATE TABLE public.store_checkout_resume_requests_v1 (
 request_id uuid PRIMARY KEY REFERENCES public.store_checkout_creation_receipts(request_id) ON DELETE CASCADE,
 order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
 body_text text NOT NULL CHECK (octet_length(body_text) BETWEEN 2 AND 65536),
 expires_at timestamptz NOT NULL
);
ALTER TABLE public.store_checkout_resume_requests_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_checkout_resume_requests_v1 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.create_store_checkout_once_v2(p_request_id uuid,p_actor uuid,p_secret_hash text,p_request_hash text,p_quote_hash text,p_request_text text,p_order jsonb,p_items jsonb,p_quote jsonb,p_cart uuid,p_cart_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; o public.orders%ROWTYPE; body jsonb; r public.store_checkout_creation_receipts%ROWTYPE;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 IF p_request_text IS NULL OR octet_length(p_request_text) NOT BETWEEN 2 AND 65536 OR encode(sha256(convert_to(p_request_text,'UTF8')),'hex') IS DISTINCT FROM p_request_hash THEN RAISE EXCEPTION 'CHECKOUT_REQUEST_BODY_MISMATCH'; END IF;
 body:=p_request_text::jsonb;
 IF jsonb_typeof(body) IS DISTINCT FROM 'object' OR body ? 'creation_request_id' OR body ? 'creation_secret' OR body ? 'guest_token' OR body->>'expected_quote_hash' IS DISTINCT FROM p_quote_hash THEN RAISE EXCEPTION 'CHECKOUT_REQUEST_BODY_INVALID'; END IF;
 result:=public.create_store_checkout_once_v1(p_request_id,p_actor,p_secret_hash,p_request_hash,p_quote_hash,p_request_text,p_order,p_items,p_quote,p_cart,p_cart_items);
 IF jsonb_typeof(result->'order') IS DISTINCT FROM 'object' THEN RETURN result; END IF;
 SELECT * INTO r FROM public.store_checkout_creation_receipts WHERE request_id=p_request_id;
 SELECT * INTO o FROM public.orders WHERE id=r.order_id FOR UPDATE;
 IF NOT FOUND OR r.order_id::text IS DISTINCT FROM result->'order'->>'id' OR r.request_hash IS DISTINCT FROM p_request_hash OR r.actor_id IS DISTINCT FROM p_actor OR r.guest_secret_hash IS DISTINCT FROM p_secret_hash OR r.quote_hash IS DISTINCT FROM p_quote_hash THEN RAISE EXCEPTION 'CHECKOUT_RESUME_BINDING_MISMATCH'; END IF;
 IF o.status::text='pending' AND o.reservation_released IS FALSE AND o.reservation_expires_at>clock_timestamp() THEN
  INSERT INTO public.store_checkout_resume_requests_v1(request_id,order_id,body_text,expires_at) VALUES(p_request_id,o.id,p_request_text,o.reservation_expires_at)
  ON CONFLICT(request_id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM public.store_checkout_resume_requests_v1 s WHERE s.request_id=p_request_id AND s.order_id=o.id AND s.body_text=p_request_text AND s.expires_at=o.reservation_expires_at) THEN RAISE EXCEPTION 'CHECKOUT_RESUME_BODY_CHANGED'; END IF;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.create_store_checkout_once_v2(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_store_checkout_once_v2(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb) TO service_role;

CREATE FUNCTION public.recover_store_checkout_journey_v1(p_request_id uuid,p_actor uuid,p_secret_hash text,p_request_hash text,p_quote_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE proof jsonb; r public.store_checkout_creation_receipts%ROWTYPE; o public.orders%ROWTYPE; body text; disposition text:='recorded';
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_request_hash IS NOT NULL THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 -- Original RPC obtains actor/request/order locks and checks the exact proof scope.
 proof:=public.recover_store_checkout_creation_v1(p_request_id,p_actor,p_secret_hash,NULL,p_quote_hash);
 IF proof IS NULL THEN RETURN jsonb_build_object('proof',NULL,'disposition','recorded','body_text',NULL); END IF;
 IF proof->>'state' IS DISTINCT FROM 'ready' THEN RETURN jsonb_build_object('proof',proof,'disposition','recorded','body_text',NULL); END IF;
 SELECT * INTO r FROM public.store_checkout_creation_receipts WHERE request_id=p_request_id;
 SELECT * INTO o FROM public.orders WHERE id=r.order_id FOR UPDATE;
 IF NOT FOUND OR o.id::text IS DISTINCT FROM proof->>'order_id' OR o.payment_mode IS DISTINCT FROM r.committed_payment_mode OR o.total_cents::bigint IS DISTINCT FROM r.committed_total_cents OR o.currency IS DISTINCT FROM r.committed_currency THEN RAISE EXCEPTION 'CHECKOUT_RESUME_ORDER_CHANGED'; END IF;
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
END $$;
REVOKE ALL ON FUNCTION public.recover_store_checkout_journey_v1(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.recover_store_checkout_journey_v1(uuid,uuid,text,text,text) TO service_role;

CREATE FUNCTION public.expire_store_checkout_resume_request_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status::text<>'pending' OR NEW.reservation_released IS DISTINCT FROM FALSE THEN
  DELETE FROM public.store_checkout_resume_requests_v1 WHERE order_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.expire_store_checkout_resume_request_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER expire_store_checkout_resume_request_v1 AFTER UPDATE OF status,reservation_released ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.expire_store_checkout_resume_request_v1();

-- No raw order, bank, contact, license or payment row enters the new Realtime surface.
CREATE TABLE public.store_customer_change_hints_v1 (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 revision bigint NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_customer_change_hints_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_customer_change_hints_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.store_customer_change_hints_v1 TO authenticated;
CREATE POLICY customer_own_change_hint ON public.store_customer_change_hints_v1 FOR SELECT TO authenticated USING (auth.uid()=user_id);
CREATE FUNCTION public.bump_store_customer_change_hint_v1(p_user uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 INSERT INTO public.store_customer_change_hints_v1(user_id)
 SELECT p_user WHERE p_user IS NOT NULL AND EXISTS(SELECT 1 FROM auth.users WHERE id=p_user)
 ON CONFLICT(user_id) DO UPDATE SET revision=public.store_customer_change_hints_v1.revision+1,updated_at=now()
$$;
REVOKE ALL ON FUNCTION public.bump_store_customer_change_hint_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.notify_store_customer_change_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' THEN PERFORM public.bump_store_customer_change_hint_v1(OLD.user_id); RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN PERFORM public.bump_store_customer_change_hint_v1(OLD.user_id); END IF;
 PERFORM public.bump_store_customer_change_hint_v1(NEW.user_id);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_store_customer_change_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER store_customer_orders_hint_v1 AFTER INSERT OR UPDATE OR DELETE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.notify_store_customer_change_v1();
CREATE TRIGGER store_customer_payments_hint_v1 AFTER INSERT OR UPDATE OR DELETE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.notify_store_customer_change_v1();
CREATE TRIGGER store_customer_entitlements_hint_v1 AFTER INSERT OR UPDATE OR DELETE ON public.product_entitlements FOR EACH ROW EXECUTE FUNCTION public.notify_store_customer_change_v1();
CREATE TRIGGER store_customer_free_claims_hint_v1 AFTER INSERT OR UPDATE OR DELETE ON public.free_claims FOR EACH ROW EXECUTE FUNCTION public.notify_store_customer_change_v1();
ALTER PUBLICATION supabase_realtime ADD TABLE public.store_customer_change_hints_v1;
COMMIT;
