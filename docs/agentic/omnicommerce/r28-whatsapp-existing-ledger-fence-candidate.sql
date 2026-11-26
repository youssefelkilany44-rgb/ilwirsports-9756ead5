-- R28 REVIEW ONLY, not a migration. Requires exact existing WhatsApp definition/ACL and V8 mode trigger.
-- Quoted Store creation and retry share the same locked order as HitPay/DuitNow.
-- WhatsApp is a manual review rail, never evidence of payment.
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.claim_whatsapp_order(
  _order_id uuid, _caller_user_id uuid DEFAULT NULL, _guest_token uuid DEFAULT NULL,
  _verified_quote_hash text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_ref text := 'whatsapp:' || _order_id::text;
  v_count integer;
  v_created boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service_role_required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
  IF (
    (v_order.user_id IS NOT NULL AND v_order.user_id = _caller_user_id)
    OR (v_order.user_id IS NULL AND _guest_token IS NOT NULL
      AND v_order.guest_token = _guest_token AND v_order.guest_expires_at IS NOT NULL
      AND v_order.guest_expires_at > now())
  ) IS NOT TRUE THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF v_order.status::text NOT IN ('pending', 'pending_review')
     OR v_order.reservation_released IS TRUE
     OR v_order.reservation_expires_at IS NULL OR v_order.reservation_expires_at <= now()
     OR v_order.total_cents IS NULL OR v_order.total_cents <= 0
     OR v_order.currency IS NULL OR btrim(v_order.currency) = '' THEN
    RAISE EXCEPTION 'order_not_payable';
  END IF;
  IF v_order.commerce_quote IS NOT NULL THEN
    IF v_order.payment_mode IS DISTINCT FROM 'live' THEN RAISE EXCEPTION 'MANUAL_STORE_PAYMENT_MODE_NOT_LIVE'; END IF;
    IF _verified_quote_hash IS NULL OR _verified_quote_hash !~ '^[a-f0-9]{64}$'
       OR v_order.commerce_quote->>'quote_hash' IS DISTINCT FROM _verified_quote_hash
       OR v_order.commerce_quote->>'grand_total_cents' IS DISTINCT FROM v_order.total_cents::text
       OR v_order.commerce_quote->>'currency' IS DISTINCT FROM v_order.currency THEN
      RAISE EXCEPTION 'order_quote_mismatch';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id=v_order.id) OR NOT EXISTS (
    SELECT 1 FROM public.order_entitlements e WHERE e.order_id = v_order.id
      AND e.user_id = v_order.user_id AND e.amount_cents = v_order.total_cents
      AND e.amount_cents > 0 AND e.currency = v_order.currency AND e.state = 'pending'
  ) THEN RAISE EXCEPTION 'order_price_unverified';
  END IF;
  -- A provider request can exist before its payments row is recorded. Both
  -- payment starters lock the order, so this also closes that race.
  IF EXISTS (SELECT 1 FROM public.store_payment_attempts a WHERE a.order_id = _order_id) THEN
    RAISE EXCEPTION 'hitpay_attempt_exists';
  END IF;
  -- Any other provider row, including failed/refunded/unknown status or NULL
  -- provider, is an unresolved competing ledger. This fence is unconditional.
  IF EXISTS (SELECT 1 FROM public.payments p WHERE p.order_id=_order_id
       AND p.provider::text IS DISTINCT FROM 'whatsapp') THEN
    RAISE EXCEPTION 'payment_reconciliation_required';
  END IF;
  SELECT count(*) INTO v_count FROM public.payments p
    WHERE p.order_id = _order_id AND p.provider::text = 'whatsapp';
  IF v_count > 1 THEN RAISE EXCEPTION 'duplicate_whatsapp_claims'; END IF;
  IF EXISTS (SELECT 1 FROM public.payments p WHERE p.provider_ref = v_ref
    AND p.order_id IS DISTINCT FROM _order_id) THEN
    RAISE EXCEPTION 'payment_reference_conflict';
  END IF;
  IF v_count = 1 THEN
    SELECT * INTO v_payment FROM public.payments p
      WHERE p.order_id = _order_id AND p.provider::text = 'whatsapp' FOR UPDATE;
    IF (v_payment.status::text IN ('pending', 'pending_review')) IS NOT TRUE
       OR v_payment.user_id IS DISTINCT FROM v_order.user_id
       OR v_payment.amount_cents IS DISTINCT FROM v_order.total_cents
       OR v_payment.currency IS DISTINCT FROM v_order.currency THEN
      RAISE EXCEPTION 'payment_reconciliation_required';
    END IF;
    IF v_order.commerce_quote IS NOT NULL AND (
      v_payment.provider_ref IS DISTINCT FROM v_ref OR v_payment.status::text IS DISTINCT FROM 'pending_review'
      OR v_order.status::text IS DISTINCT FROM 'pending_review'
      OR NOT EXISTS(SELECT 1 FROM public.store_audit_log a WHERE a.actor IS NOT DISTINCT FROM _caller_user_id
        AND a.entity='payments' AND a.entity_id=v_payment.id AND a.action='whatsapp_claim_submitted'
        AND a.after->>'order_id'=_order_id::text AND a.after->>'quote_hash'=_verified_quote_hash)
    ) THEN RAISE EXCEPTION 'payment_reconciliation_required'; END IF;
    IF v_order.commerce_quote IS NULL THEN
      UPDATE public.payments SET provider_ref = v_ref, status = 'pending_review'
        WHERE id = v_payment.id;
    END IF;
  ELSE
    IF v_order.commerce_quote IS NOT NULL AND v_order.status::text IS DISTINCT FROM 'pending' THEN
      RAISE EXCEPTION 'payment_reconciliation_required';
    END IF;
    INSERT INTO public.payments(order_id, user_id, provider, provider_ref, amount_cents, currency, status)
      VALUES (_order_id, v_order.user_id, 'whatsapp', v_ref, v_order.total_cents, v_order.currency, 'pending_review')
      RETURNING * INTO v_payment;
    v_created := true;
    INSERT INTO public.store_audit_log(actor, action, entity, entity_id, before, after)
      VALUES (_caller_user_id, 'whatsapp_claim_submitted', 'payments', v_payment.id,
        jsonb_build_object('order_status', v_order.status::text),
        jsonb_build_object('order_id', _order_id, 'payment_status', 'pending_review', 'quote_hash', _verified_quote_hash));
  END IF;
  IF v_order.status::text = 'pending' THEN
    UPDATE public.orders SET status = 'pending_review' WHERE id = _order_id;
  END IF;
  RETURN jsonb_build_object('payment_id', v_payment.id, 'created', v_created);
END;
$$;
REVOKE ALL ON FUNCTION public.claim_whatsapp_order(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_order(uuid, uuid, uuid, text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
