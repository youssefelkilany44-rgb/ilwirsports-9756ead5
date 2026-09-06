-- Spec 006 CK-04: ledger persistence is mandatory before exposing a payment URL.
BEGIN;
ALTER TABLE public.payments ALTER COLUMN user_id DROP NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.payments'::regclass AND conname='payments_guest_order_required') THEN
    ALTER TABLE public.payments ADD CONSTRAINT payments_guest_order_required
      CHECK (user_id IS NOT NULL OR order_id IS NOT NULL) NOT VALID;
  END IF;
END $$;
ALTER TABLE public.payments VALIDATE CONSTRAINT payments_guest_order_required;
CREATE TABLE IF NOT EXISTS public.store_payment_attempts (
  order_id uuid NOT NULL REFERENCES public.orders(id),
  mode text NOT NULL CHECK (mode IN ('sandbox', 'live')),
  attempt_token uuid NOT NULL DEFAULT gen_random_uuid(),
  quote_hash text NOT NULL,
  state text NOT NULL DEFAULT 'creating' CHECK (state IN ('creating', 'ready')),
  provider_ref text,
  url text,
  payment_id uuid REFERENCES public.payments(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, mode),
  UNIQUE (mode, provider_ref)
);
ALTER TABLE public.store_payment_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_payment_attempts FROM anon, authenticated;
GRANT ALL ON public.store_payment_attempts TO service_role;

CREATE OR REPLACE FUNCTION public.begin_store_payment_attempt(_order_id uuid, _mode text, _quote_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.orders%ROWTYPE; _attempt public.store_payment_attempts%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'SERVER_ONLY'; END IF;
  IF _mode IS NULL OR _mode NOT IN ('sandbox','live') THEN RAISE EXCEPTION 'INVALID_MODE'; END IF;
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR _order.status <> 'pending' OR _order.reservation_expires_at IS NULL OR
     _order.reservation_expires_at <= now() OR _order.reservation_released OR
     (_order.user_id IS NULL AND (_order.guest_token IS NULL OR _order.guest_expires_at IS NULL OR _order.guest_expires_at <= now())) OR
     _order.payment_mode IS DISTINCT FROM _mode OR
     _order.commerce_quote IS NULL OR _order.commerce_quote->>'quote_hash' IS DISTINCT FROM _quote_hash OR
     _order.total_cents <= 0 OR _order.total_cents IS DISTINCT FROM (_order.commerce_quote->>'grand_total_cents')::int OR
     _order.currency IS DISTINCT FROM _order.commerce_quote->>'currency' THEN
    RAISE EXCEPTION 'ORDER_NOT_PAYABLE';
  END IF;
  -- A mode switch never opens a second provider request for the same order.
  IF EXISTS (SELECT 1 FROM public.store_payment_attempts WHERE order_id = _order_id AND mode <> _mode) THEN
    RAISE EXCEPTION 'ORDER_PAYMENT_MODE_CHANGED';
  END IF;
  SELECT * INTO _attempt FROM public.store_payment_attempts WHERE order_id = _order_id AND mode = _mode;
  IF FOUND THEN RETURN to_jsonb(_attempt) || jsonb_build_object('claimed', false); END IF;
  INSERT INTO public.store_payment_attempts(order_id, mode, quote_hash) VALUES (_order_id, _mode, _quote_hash) RETURNING * INTO _attempt;
  RETURN to_jsonb(_attempt) || jsonb_build_object('claimed', true);
END $$;

CREATE OR REPLACE FUNCTION public.complete_store_payment_attempt(_order_id uuid, _mode text, _attempt_token uuid, _provider_ref text, _url text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.orders%ROWTYPE; _attempt public.store_payment_attempts%ROWTYPE; _payment_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'SERVER_ONLY'; END IF;
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  SELECT * INTO _attempt FROM public.store_payment_attempts WHERE order_id = _order_id AND mode = _mode FOR UPDATE;
  IF NOT FOUND OR _attempt.attempt_token IS DISTINCT FROM _attempt_token OR _order.commerce_quote IS NULL OR
     _order.payment_mode IS DISTINCT FROM _mode OR
     _attempt.quote_hash IS DISTINCT FROM _order.commerce_quote->>'quote_hash' OR
     COALESCE(_provider_ref,'') = '' OR COALESCE(_url,'') !~ '^https://' THEN RAISE EXCEPTION 'INVALID_PAYMENT_ATTEMPT'; END IF;
  IF _attempt.state = 'ready' THEN
    IF _attempt.provider_ref IS DISTINCT FROM _provider_ref OR _attempt.url IS DISTINCT FROM _url THEN RAISE EXCEPTION 'PAYMENT_ATTEMPT_IMMUTABLE'; END IF;
    RETURN _attempt.payment_id;
  END IF;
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

CREATE OR REPLACE FUNCTION public.guard_commerce_payment_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.orders%ROWTYPE;
BEGIN
  SELECT * INTO _order FROM public.orders WHERE id=NEW.order_id;
  IF FOUND AND _order.commerce_quote IS NOT NULL AND NEW.user_id IS DISTINCT FROM _order.user_id THEN
    RAISE EXCEPTION 'COMMERCE_PAYMENT_OWNER_MISMATCH';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS commerce_payment_owner_guard ON public.payments;
CREATE TRIGGER commerce_payment_owner_guard BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_commerce_payment_owner();
REVOKE ALL ON FUNCTION public.begin_store_payment_attempt(uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_store_payment_attempt(uuid,text,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_store_payment_attempt(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_store_payment_attempt(uuid,text,uuid,text,text) TO service_role;
COMMIT;
