BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.refund_requests
  ADD COLUMN IF NOT EXISTS payment_id uuid REFERENCES public.payments(id),
  ADD COLUMN IF NOT EXISTS restock_requested boolean,
  ADD COLUMN IF NOT EXISTS restock_eligible boolean,
  ADD COLUMN IF NOT EXISTS settled_at timestamptz;
-- Provider authority must not be forgeable via an authenticated admin PATCH.
REVOKE INSERT, UPDATE, DELETE ON public.refund_requests FROM anon, authenticated;

DO $repair$
DECLARE body text := pg_get_functiondef('public.create_order_refund_reversal(uuid)'::regprocedure);
BEGIN
  IF position('SELECT * INTO v_orig FROM public.orders WHERE id = _order_id;' IN body) = 0 THEN
    RAISE EXCEPTION 'refund reversal preflight: definition changed';
  END IF;
  -- RETURNS TABLE(id, ...) makes unqualified id ambiguous. The parent lock
  -- also serializes reversal calls from webhooks and reconciliation.
  EXECUTE replace(body, 'SELECT * INTO v_orig FROM public.orders WHERE id = _order_id;',
    'SELECT o.* INTO v_orig FROM public.orders o WHERE o.id = _order_id FOR UPDATE;');
END $repair$;

CREATE OR REPLACE FUNCTION public.guard_refund_claim()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE o public.orders%ROWTYPE; p public.payments%ROWTYPE; refunded bigint;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.order_id, NEW.payment_id, NEW.amount_cents, NEW.idempotency_key,
           NEW.restock_requested, NEW.restock_eligible, NEW.rail_id)
       IS DISTINCT FROM ROW(OLD.order_id, OLD.payment_id, OLD.amount_cents, OLD.idempotency_key,
           OLD.restock_requested, OLD.restock_eligible, OLD.rail_id) THEN
      RAISE EXCEPTION 'refund_claim_immutable';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO o FROM public.orders WHERE id = NEW.order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'refund_order_missing'; END IF;
  -- SQL-03 compatibility: callers that predate payment_id/restock_requested
  -- (the deployed admin claim and HitPay webhook inserts) must not lose a
  -- provider refund. Bind the order's captured payment and never restock
  -- implicitly; over-capture protection below still applies.
  IF NEW.payment_id IS NULL THEN
    SELECT id INTO NEW.payment_id FROM public.payments
     WHERE order_id = o.id AND status::text IN ('paid', 'succeeded')
     ORDER BY created_at DESC, id DESC LIMIT 1;
  END IF;
  NEW.restock_requested := coalesce(NEW.restock_requested, false);
  SELECT * INTO p FROM public.payments WHERE id = NEW.payment_id AND order_id = o.id FOR UPDATE;
  IF NOT FOUND OR p.status::text NOT IN ('paid', 'succeeded')
     OR NEW.status NOT IN ('processing', 'refunded')
     OR NEW.amount_cents IS NULL OR NEW.amount_cents <= 0 THEN RAISE EXCEPTION 'refund_claim_invalid'; END IF;
  -- A pre-settled row is only a provider-confirmed refund: the snapshot RPC
  -- (GUC-bound) or a service-role webhook insert that carries the provider
  -- reference. It never requests restock.
  IF NEW.status = 'refunded' THEN
    IF NEW.restock_requested
       OR NOT (current_setting('ilwir.refund_snapshot', true) = NEW.order_id::text
         OR (nullif(btrim(NEW.provider_ref), '') IS NOT NULL
             AND auth.role() IS NOT DISTINCT FROM 'service_role')) THEN
      RAISE EXCEPTION 'refund_claim_invalid';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.refund_requests WHERE order_id = o.id
    AND status IN ('processing', 'UNVERIFIED')) THEN RAISE EXCEPTION 'REFUND_ALREADY_IN_FLIGHT'; END IF;
  -- Money already moved at the provider is always recorded; only a NEW app
  -- claim waits for earlier provider refunds to settle locally.
  IF NEW.status = 'processing' AND EXISTS (SELECT 1 FROM public.refund_requests WHERE order_id = o.id
    AND status = 'refunded' AND settled_at IS NULL) THEN RAISE EXCEPTION 'REFUND_SETTLEMENT_RECONCILIATION_REQUIRED'; END IF;
  SELECT coalesce(sum(amount_cents), 0) INTO refunded FROM public.refund_requests
    WHERE order_id = o.id AND status = 'refunded';
  IF refunded + NEW.amount_cents > p.amount_cents THEN RAISE EXCEPTION 'EXCEEDS_CAPTURED_AMOUNT'; END IF;
  NEW.restock_eligible := o.status::text IN ('paid', 'packed');
  NEW.settled_at := NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_refund_claim() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_refund_claim BEFORE INSERT OR UPDATE ON public.refund_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_refund_claim();

CREATE OR REPLACE FUNCTION public.settle_order_refund(_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r public.refund_requests%ROWTYPE; o public.orders%ROWTYPE;
  p public.payments%ROWTYPE; total bigint; restored integer := 0;
BEGIN
  SELECT * INTO r FROM public.refund_requests WHERE idempotency_key = _key;
  IF NOT FOUND OR r.status <> 'refunded' OR nullif(btrim(r.provider_ref), '') IS NULL THEN
    RAISE EXCEPTION 'refund_provider_confirmation_required';
  END IF;
  -- Same lock order as claim. Nothing here calls a payment provider.
  SELECT * INTO o FROM public.orders WHERE id = r.order_id FOR UPDATE;
  SELECT * INTO p FROM public.payments WHERE id = r.payment_id AND order_id = o.id FOR UPDATE;
  IF NOT FOUND OR r.restock_requested IS NULL OR r.restock_eligible IS NULL THEN
    RAISE EXCEPTION 'legacy_refund_intent_requires_review';
  END IF;
  SELECT * INTO r FROM public.refund_requests WHERE idempotency_key = _key FOR UPDATE;
  IF r.settled_at IS NOT NULL THEN RETURN jsonb_build_object('settled', true, 'already', true); END IF;
  SELECT coalesce(sum(amount_cents), 0) INTO total FROM public.refund_requests
    WHERE order_id = o.id AND status = 'refunded';
  IF total > p.amount_cents THEN RAISE EXCEPTION 'refund_ledger_over_capture'; END IF;
  IF total = p.amount_cents THEN
    UPDATE public.payments SET status = 'refunded' WHERE id = p.id;
    -- Check both original eligibility and current shipping state. A refund
    -- initiated before shipping must not restore goods subsequently shipped.
    IF r.restock_requested AND r.restock_eligible AND o.status::text = 'refunded' AND NOT coalesce(o.stock_restored, false) THEN
      RAISE EXCEPTION 'refund_fulfilment_history_requires_review';
    END IF;
    IF r.restock_requested AND r.restock_eligible AND o.status::text IN ('paid', 'packed') THEN
      restored := public.restock_order_items(o.id);
    END IF;
    UPDATE public.orders SET status = 'refunded' WHERE id = o.id;
    PERFORM public.create_order_refund_reversal(o.id);
  END IF;
  UPDATE public.refund_requests SET settled_at = now() WHERE id = r.id;
  RETURN jsonb_build_object('settled', true, 'full', total = p.amount_cents, 'restored', restored);
END $$;
REVOKE ALL ON FUNCTION public.settle_order_refund(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_order_refund(text) TO service_role;

-- Verified webhook snapshots and app claims share the same order lock. An
-- ambiguous in-flight app call is never counted again as an external refund.
CREATE OR REPLACE FUNCTION public.record_hitpay_refund_snapshot(_payment_id uuid, _cumulative integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.payments%ROWTYPE; total bigint; k text; inserted boolean := false; r record;
BEGIN
  SELECT * INTO p FROM public.payments WHERE id = _payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'refund_payment_missing'; END IF;
  PERFORM 1 FROM public.orders WHERE id = p.order_id FOR UPDATE;
  SELECT * INTO p FROM public.payments WHERE id = _payment_id FOR UPDATE;
  IF p.status::text NOT IN ('succeeded', 'refunded') OR _cumulative <= 0 OR _cumulative > p.amount_cents
     OR nullif(p.provider_ref, '') IS NULL THEN RAISE EXCEPTION 'refund_snapshot_invalid'; END IF;
  IF EXISTS (SELECT 1 FROM public.refund_requests WHERE order_id = p.order_id AND status IN ('processing', 'UNVERIFIED')) THEN
    RAISE EXCEPTION 'refund_app_outcome_requires_reconciliation';
  END IF;
  SELECT coalesce(sum(amount_cents), 0) INTO total FROM public.refund_requests
    WHERE order_id = p.order_id AND status = 'refunded';
  IF _cumulative < total THEN RETURN jsonb_build_object('inserted', false, 'stale', true); END IF;
  -- Finish any already recorded app refund before allowing another snapshot.
  FOR r IN SELECT idempotency_key FROM public.refund_requests
    WHERE order_id = p.order_id AND status = 'refunded' AND settled_at IS NULL ORDER BY created_at, id
  LOOP PERFORM public.settle_order_refund(r.idempotency_key); END LOOP;
  IF _cumulative > total THEN
    k := 'hitpay:snapshot:' || p.provider_ref || ':' || _cumulative;
    PERFORM set_config('ilwir.refund_snapshot', p.order_id::text, true);
    INSERT INTO public.refund_requests(order_id, payment_id, idempotency_key, rail_id, amount_cents,
      status, provider_ref, restock_requested, reason)
    VALUES (p.order_id, p.id, k, 'hitpay-online', _cumulative - total,
      'refunded', p.provider_ref, false, 'Verified HitPay cumulative refund snapshot');
    PERFORM set_config('ilwir.refund_snapshot', '', true);
    PERFORM public.settle_order_refund(k);
    inserted := true;
  END IF;
  RETURN jsonb_build_object('inserted', inserted, 'settled', true);
END $$;
REVOKE ALL ON FUNCTION public.record_hitpay_refund_snapshot(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_hitpay_refund_snapshot(uuid, integer) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
