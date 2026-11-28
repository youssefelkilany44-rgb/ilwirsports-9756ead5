-- R133: immutable, order-bound payment instrument evidence; never settlement authority.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.store_payment_instrument_evidence_v1(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
 order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
 payment_mode text NOT NULL CHECK(payment_mode IN ('sandbox','live')),
 provider_reference text NOT NULL CHECK(provider_reference ~ '^[A-Za-z0-9_-]{1,128}$'),
 provider_charge_id text NOT NULL CHECK(provider_charge_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 method_code text NOT NULL CHECK(method_code IN ('card','fpx','duitnow','touch_n_go','grabpay_direct','shopee_pay','paynow_online','wechat','alipay','promptpay','truemoney','vietqr','qris','upi','gcash')),
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(payment_id,provider_charge_id,method_code)
);
CREATE INDEX store_payment_instrument_evidence_order_v1 ON public.store_payment_instrument_evidence_v1(order_id);
ALTER TABLE public.store_payment_instrument_evidence_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_payment_instrument_evidence_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.store_payment_instrument_evidence_v1 TO service_role;
CREATE FUNCTION public.record_store_payment_instrument_v1(p_order uuid,p_ref text,p_mode text,p_charge text,p_method text,p_amount int,p_currency text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders%ROWTYPE; p public.payments%ROWTYPE;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'PAYMENT_INSTRUMENT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_order IS NULL OR p_ref IS NULL OR p_ref !~ '^[A-Za-z0-9_-]{1,128}$' OR p_charge IS NULL OR p_charge !~ '^[A-Za-z0-9_-]{1,128}$' OR p_mode IS NULL OR p_mode NOT IN ('sandbox','live') OR p_amount IS NULL OR p_amount<=0 OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' OR p_method IS NULL OR p_method NOT IN ('card','fpx','duitnow','touch_n_go','grabpay_direct','shopee_pay','paynow_online','wechat','alipay','promptpay','truemoney','vietqr','qris','upi','gcash') THEN RETURN false; END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order FOR SHARE NOWAIT;
 IF NOT FOUND OR o.payment_mode IS DISTINCT FROM p_mode OR o.total_cents IS DISTINCT FROM p_amount OR upper(o.currency) IS DISTINCT FROM p_currency THEN RETURN false; END IF;
 BEGIN
  SELECT * INTO STRICT p FROM public.payments WHERE order_id=p_order AND provider::text='hitpay' AND provider_ref=p_ref FOR UPDATE NOWAIT;
 EXCEPTION WHEN no_data_found OR too_many_rows THEN RETURN false; END;
 IF p.status::text NOT IN ('succeeded','refunded') OR p.amount_cents IS DISTINCT FROM p_amount OR upper(p.currency) IS DISTINCT FROM p_currency THEN RETURN false; END IF;
 -- Lock the provider charge as well as the payment row. A charge associated
 -- with a different payment must not be recorded again.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('payment-instrument:'||p_mode||':'||p_charge,0)) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM public.store_payment_instrument_evidence_v1 WHERE payment_mode=p_mode AND provider_charge_id=p_charge AND payment_id<>p.id) THEN RETURN false; END IF;
 INSERT INTO public.store_payment_instrument_evidence_v1(payment_id,order_id,payment_mode,provider_reference,provider_charge_id,method_code,amount_cents,currency)
 VALUES(p.id,p_order,p_mode,p_ref,p_charge,p_method,p_amount,p_currency)
 ON CONFLICT(payment_id,provider_charge_id,method_code) DO NOTHING;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.record_store_payment_instrument_v1(uuid,text,text,text,text,int,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.record_store_payment_instrument_v1(uuid,text,text,text,text,int,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
