-- Owner-approved policy, local release candidate. No historical order repricing.
BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id='fcab8016-5601-4470-92fe-851983087dfb'
    AND slug='ilwir-obsidian-energy' AND product_kind='physical') THEN
    RAISE EXCEPTION 'REVIEW_VOLUME_PRODUCT_MAPPING';
  END IF;
  UPDATE public.store_volume_tiers SET product_id='fcab8016-5601-4470-92fe-851983087dfb'
    WHERE id='0ee06728-5346-4e68-b58a-1276d84ab779' AND product_id IS NULL AND min_qty=3 AND discount_pct=10;
  IF EXISTS (SELECT 1 FROM public.store_volume_tiers WHERE active AND product_id IS NULL) THEN
    RAISE EXCEPTION 'REVIEW_UNSCOPED_VOLUME_CAMPAIGN';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.reserve_commerce_quote_stock(_order_id uuid, _quote jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.orders%ROWTYPE; r record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'SERVER_ONLY'; END IF;
  SELECT * INTO _order FROM public.orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND OR _order.status <> 'pending' OR _order.reservation_released OR
     _order.reservation_expires_at IS NOT NULL OR _order.commerce_quote IS NOT NULL THEN
    RAISE EXCEPTION 'ORDER_NOT_RESERVABLE';
  END IF;
  FOR r IN
    SELECT (line->>'variant_id')::uuid AS variant_id, SUM((line->>'quantity')::int)::int AS quantity
    FROM jsonb_array_elements(_quote->'lines') line
    WHERE line->>'inventory_policy'='stock'
    GROUP BY line->>'variant_id' ORDER BY line->>'variant_id'
  LOOP
    IF r.quantity <= 0 THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
    UPDATE public.product_variants SET reserved=reserved+r.quantity
      WHERE id=r.variant_id AND stock-reserved >= r.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'INSUFFICIENT_STOCK'; END IF;
  END LOOP;
  UPDATE public.orders SET reservation_expires_at=now()+interval '30 minutes' WHERE id=_order_id;
END $$;
REVOKE ALL ON FUNCTION public.reserve_commerce_quote_stock(uuid,jsonb) FROM PUBLIC, anon, authenticated;
-- Called only by the SECURITY DEFINER finalizer; not exposed as a separate RPC.
REVOKE ALL ON FUNCTION public.reserve_commerce_quote_stock(uuid,jsonb) FROM service_role;

CREATE OR REPLACE FUNCTION public.reserve_order_stock(_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.orders%ROWTYPE; r record;
BEGIN
  SELECT * INTO _order FROM public.orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF auth.role() IS DISTINCT FROM 'service_role' AND
    (auth.uid() IS NULL OR _order.user_id IS DISTINCT FROM auth.uid()) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _order.status <> 'pending' OR _order.reservation_released THEN RAISE EXCEPTION 'ORDER_NOT_RESERVABLE'; END IF;
  IF _order.reservation_expires_at IS NOT NULL THEN
    IF _order.reservation_expires_at <= now() THEN RAISE EXCEPTION 'RESERVATION_EXPIRED'; END IF;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.order_items WHERE order_id=_order_id) THEN RAISE EXCEPTION 'ORDER_EMPTY'; END IF;
  FOR r IN
    SELECT oi.variant_id, SUM(oi.quantity)::int AS quantity
    FROM public.order_items oi JOIN public.product_variants v ON v.id=oi.variant_id
    JOIN public.products p ON p.id=v.product_id
    WHERE oi.order_id=_order_id AND p.product_kind='physical' AND NOT COALESCE(p.preorder,false)
    GROUP BY oi.variant_id ORDER BY oi.variant_id
  LOOP
    IF r.quantity <= 0 THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
    UPDATE public.product_variants SET reserved=reserved+r.quantity
      WHERE id=r.variant_id AND stock-reserved >= r.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'INSUFFICIENT_STOCK'; END IF;
  END LOOP;
  UPDATE public.orders SET reservation_expires_at=now()+interval '30 minutes' WHERE id=_order_id;
END $$;

CREATE OR REPLACE FUNCTION public.orders_decrement_stock_on_paid()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record;
BEGIN
  IF NEW.status='paid' AND OLD.status IS DISTINCT FROM 'paid' THEN
    IF OLD.commerce_quote IS NOT NULL AND (OLD.status NOT IN ('pending','pending_review') OR OLD.reservation_released OR
       OLD.reservation_expires_at IS NULL OR (OLD.status='pending' AND OLD.reservation_expires_at <= now())) THEN
      RAISE EXCEPTION 'PAYMENT_REQUIRES_RECONCILIATION';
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
END $$;

CREATE OR REPLACE FUNCTION public.orders_release_reservation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record;
BEGIN
  IF NEW.status IN ('failed','cancelled','abandoned') AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF OLD.status IN ('paid','packed','shipped','delivered','refund_requested','refunded') THEN
      RAISE EXCEPTION 'PAID_ORDER_REQUIRES_REFUND_FLOW';
    END IF;
    IF NOT COALESCE(OLD.reservation_released,false) AND OLD.reservation_expires_at IS NOT NULL THEN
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
        UPDATE public.product_variants SET reserved=reserved-r.quantity WHERE id=r.variant_id AND reserved >= r.quantity;
        IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_RECONCILIATION_REQUIRED'; END IF;
      END LOOP;
    END IF;
    DELETE FROM public.commerce_welcome_claims WHERE order_id=NEW.id;
    NEW.reservation_released := true;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.reserve_order_stock(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_order_stock(uuid) TO authenticated, service_role;

-- pg_cron connects as postgres without a request JWT, so auth.role() is NULL and
-- guard_commerce_quote would reject the sweep of any quoted order. The claim is
-- raised INSIDE the body, transaction-locally, and restored on both paths.
--
-- It is deliberately not a function-level `SET "request.jwt.claim.role"` clause:
-- that form is evaluated as DDL at CREATE time and the Supabase SQL Editor role
-- is refused it with 42501 (permission denied to set parameter), which aborts
-- this entire migration. set_config() at run time is the same privilege every
-- PostgREST request already exercises. Do not relax the order quote guard.
CREATE OR REPLACE FUNCTION public.release_expired_reservations()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  UPDATE public.orders SET status='abandoned'
  WHERE status='pending' AND reservation_expires_at IS NOT NULL
    AND reservation_expires_at < now();
  PERFORM set_config('request.jwt.claim.role', _caller_role, true);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('request.jwt.claim.role', _caller_role, true);
  RAISE;
END $$;
REVOKE ALL ON FUNCTION public.release_expired_reservations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_reservations() TO service_role;
COMMIT;
