-- R130: append-only operational shipping choices, separate from checkout money.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.store_order_shipping_assignments_v1 (
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
 actor uuid NOT NULL,
 previous_id uuid,
 revision integer NOT NULL CHECK(revision>0),
 rate_id uuid,
 rate_region text,
 rate_label text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(order_id,revision),
 CHECK((rate_id IS NULL AND rate_region IS NULL AND rate_label IS NULL) OR (rate_id IS NOT NULL AND rate_region IS NOT NULL AND rate_label IS NOT NULL))
);
ALTER TABLE public.store_order_shipping_assignments_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_order_shipping_assignments_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.store_order_shipping_assignments_v1 TO service_role;
-- The old API targeted shipping_rate_id together with totals. Reject that
-- legacy write even if a historical order has no commerce_quote.
CREATE FUNCTION public.guard_order_checkout_shipping_reference_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF ROW(NEW.shipping_rate_id,NEW.shipping_cents,NEW.total_cents,NEW.currency)
 IS DISTINCT FROM ROW(OLD.shipping_rate_id,OLD.shipping_cents,OLD.total_cents,OLD.currency)
 THEN RAISE EXCEPTION 'CHECKOUT_SHIPPING_REFERENCE_IMMUTABLE' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER zz_order_checkout_shipping_reference_v1
 BEFORE UPDATE OF shipping_rate_id ON public.orders
 FOR EACH ROW EXECUTE FUNCTION public.guard_order_checkout_shipping_reference_v1();
REVOKE ALL ON FUNCTION public.guard_order_checkout_shipping_reference_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.assign_order_operational_shipping_v1(p_actor uuid,p_order uuid,p_rate uuid,p_expected uuid,p_operation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders%ROWTYPE; r public.shipping_rates%ROWTYPE; prior public.store_order_shipping_assignments_v1%ROWTYPE; saved public.store_order_shipping_assignments_v1%ROWTYPE; replayed boolean:=false;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_actor IS NULL OR
 NOT coalesce(public.has_role(p_actor,'admin') OR public.has_role(p_actor,'super_admin') OR public.has_role(p_actor,'store_manager'),false)
 THEN RAISE EXCEPTION 'ORDER_SHIPPING_FORBIDDEN' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.user_roles WHERE user_id=p_actor AND role IN ('admin'::public.app_role,'super_admin'::public.app_role,'store_manager'::public.app_role) ORDER BY id FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_SHIPPING_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_order IS NULL OR p_operation IS NULL THEN RAISE EXCEPTION 'ORDER_SHIPPING_INVALID'; END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'ORDER_SHIPPING_ISOLATION'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('order-shipping:'||p_operation::text,0));
 SELECT * INTO o FROM public.orders WHERE id=p_order FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_SHIPPING_NOT_FOUND'; END IF;
 SELECT * INTO saved FROM public.store_order_shipping_assignments_v1 WHERE id=p_operation;
 IF FOUND THEN
  IF saved.actor IS DISTINCT FROM p_actor OR saved.order_id IS DISTINCT FROM p_order OR saved.rate_id IS DISTINCT FROM p_rate OR saved.previous_id IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'ORDER_SHIPPING_OPERATION_CONFLICT'; END IF;
  replayed:=true;
 ELSE
  -- Only the immutable all-physical checkout snapshot is authoritative.
  -- Historical or mixed orders need independent review rather than guessing.
  IF o.status::text NOT IN ('pending','paid','packed') OR o.refund_of_order_id IS NOT NULL OR
   coalesce(o.commerce_quote->>'quote_hash','') !~ '^[a-f0-9]{64}$' OR
   coalesce(o.commerce_quote->>'shipping_region','')='' OR
   jsonb_typeof(o.commerce_quote->'lines') IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'ORDER_SHIPPING_SCOPE_UNVERIFIED'; END IF;
  IF jsonb_array_length(o.commerce_quote->'lines')=0 OR
   EXISTS(SELECT 1 FROM public.order_entitlements WHERE order_id=o.id) OR
   NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id) OR
   EXISTS(SELECT 1 FROM jsonb_array_elements(o.commerce_quote->'lines') l WHERE l->>'product_kind' IS DISTINCT FROM 'physical' OR NOT EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND i.variant_id::text=l->>'variant_id')) OR
   EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(o.commerce_quote->'lines') l WHERE l->>'product_kind'='physical' AND l->>'variant_id'=i.variant_id::text))
  THEN RAISE EXCEPTION 'ORDER_SHIPPING_SCOPE_UNVERIFIED'; END IF;
  SELECT * INTO prior FROM public.store_order_shipping_assignments_v1 WHERE order_id=p_order ORDER BY revision DESC LIMIT 1;
  IF prior.id IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'ORDER_SHIPPING_STALE'; END IF;
  IF p_rate IS NOT NULL THEN
   SELECT * INTO r FROM public.shipping_rates WHERE id=p_rate FOR SHARE NOWAIT;
   IF NOT FOUND OR r.currency IS DISTINCT FROM o.currency OR r.region IS DISTINCT FROM o.commerce_quote->>'shipping_region' THEN RAISE EXCEPTION 'ORDER_SHIPPING_RATE_INCOMPATIBLE'; END IF;
  END IF;
  INSERT INTO public.store_order_shipping_assignments_v1(id,order_id,actor,previous_id,revision,rate_id,rate_region,rate_label)
  VALUES(p_operation,p_order,p_actor,p_expected,coalesce(prior.revision,0)+1,p_rate,r.region,CASE WHEN p_rate IS NOT NULL THEN coalesce(nullif(btrim(r.label),''),r.region) END)
  RETURNING * INTO saved;
  INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after,idempotency_key)
  VALUES(p_actor,'store.order_operational_shipping_changed','orders',p_order,
   jsonb_build_object('assignment_id',prior.id,'rate_id',prior.rate_id),
   jsonb_build_object('assignment_id',saved.id,'rate_id',saved.rate_id,'revision',saved.revision,'checkout_money_unchanged',true),
   'order-shipping:v1:'||p_operation::text);
 END IF;
 RETURN jsonb_build_object('id',saved.id,'order_id',saved.order_id,'rate_id',saved.rate_id,'rate_region',saved.rate_region,'rate_label',saved.rate_label,'revision',saved.revision,'created_at',saved.created_at,'replayed',replayed);
END $$;
REVOKE ALL ON FUNCTION public.assign_order_operational_shipping_v1(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.assign_order_operational_shipping_v1(uuid,uuid,uuid,uuid,uuid) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
