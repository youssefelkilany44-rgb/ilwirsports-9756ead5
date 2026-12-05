-- Partial dashboard refunds: give every HitPay snapshot refund row its OWN provider_ref.
-- Before: every snapshot row carried the charge ref, so a second partial refund on one order
-- duplicated provider_ref and the strict sales-snapshot reconcile marked it unverified.
-- After: '<charge ref>:r<cumulative cents>' is unique per snapshot. Idempotent (CREATE OR REPLACE);
-- existing rows are left as they are (a single legacy row per order still counts once).
BEGIN;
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
  FOR r IN SELECT idempotency_key FROM public.refund_requests
    WHERE order_id = p.order_id AND status = 'refunded' AND settled_at IS NULL ORDER BY created_at, id
  LOOP PERFORM public.settle_order_refund(r.idempotency_key); END LOOP;
  IF _cumulative > total THEN
    k := 'hitpay:snapshot:' || p.provider_ref || ':' || _cumulative;
    PERFORM set_config('ilwir.refund_snapshot', p.order_id::text, true);
    INSERT INTO public.refund_requests(order_id, payment_id, idempotency_key, rail_id, amount_cents,
      status, provider_ref, restock_requested, reason)
    VALUES (p.order_id, p.id, k, 'hitpay-online', _cumulative - total,
      'refunded', p.provider_ref || ':r' || _cumulative, false, 'Verified HitPay cumulative refund snapshot');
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
