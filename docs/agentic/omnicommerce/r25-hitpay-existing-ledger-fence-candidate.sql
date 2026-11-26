-- REVIEW-ONLY T067/T070 successor; NOT a migration and NOT authorized to execute.
-- Parent source: supabase/migrations/20260906111000_store_payment_attempts.sql
-- Parent SHA256: da9513cec6a63081efd6e0519aa426f1698e756f5f14cf3e3d2be268ca64f4ab
-- Require exact native pg_get_functiondef/ACL/table/policy preimages and Agent02/05 review.
-- R28: preserve claim/retry and late provider-ledger persistence; refuse incompatible ledger rows.
-- Verify exact installed begin/complete/WhatsApp definitions, owner/effective ACL and V8 trigger before install.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
CREATE OR REPLACE FUNCTION public.begin_store_payment_attempt(_order_id uuid, _mode text, _quote_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE _order public.orders%ROWTYPE; _attempt public.store_payment_attempts%ROWTYPE;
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
  -- A mode switch never opens a second provider request for the same order.
  IF EXISTS (SELECT 1 FROM public.store_payment_attempts WHERE order_id = _order_id AND mode <> _mode) THEN
    RAISE EXCEPTION 'ORDER_PAYMENT_MODE_CHANGED';
  END IF;
  SELECT * INTO _attempt FROM public.store_payment_attempts WHERE order_id = _order_id AND mode = _mode FOR UPDATE;
  IF FOUND THEN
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
COMMIT;
