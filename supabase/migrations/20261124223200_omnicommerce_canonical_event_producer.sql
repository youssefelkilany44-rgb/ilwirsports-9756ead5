-- Agent02 canonical commerce events, forward-only candidate. Apply only after Agent05 review.
-- The existing audit ledger is the only event source. No historical event synthesis.
BEGIN;
SET LOCAL lock_timeout='8s';
SET LOCAL statement_timeout='45s';
ALTER TABLE public.store_audit_log
 ADD COLUMN IF NOT EXISTS event_type text,
 ADD COLUMN IF NOT EXISTS schema_version smallint,
 ADD COLUMN IF NOT EXISTS aggregate_kind text,
 ADD COLUMN IF NOT EXISTS aggregate_id uuid,
 ADD COLUMN IF NOT EXISTS aggregate_revision bigint,
 ADD COLUMN IF NOT EXISTS transaction_identity text,
 ADD COLUMN IF NOT EXISTS occurred_at timestamptz,
 ADD COLUMN IF NOT EXISTS event_payload jsonb;
ALTER TABLE public.store_audit_log ADD CONSTRAINT store_audit_omni_v1_shape CHECK (
 (event_type IS NULL AND schema_version IS NULL AND aggregate_kind IS NULL AND aggregate_id IS NULL
  AND aggregate_revision IS NULL AND transaction_identity IS NULL AND occurred_at IS NULL AND event_payload IS NULL)
 OR (event_type IS NOT NULL AND schema_version IS NOT DISTINCT FROM 1 AND aggregate_kind IS NOT NULL
  AND aggregate_id IS NOT NULL AND aggregate_revision IS NOT NULL AND aggregate_revision>0
  AND transaction_identity IS NOT NULL AND occurred_at IS NOT NULL AND event_payload IS NOT NULL
  AND jsonb_typeof(event_payload)='object' AND idempotency_key IS NOT NULL
  AND action='omni.event.v1' AND entity_id IS NOT DISTINCT FROM aggregate_id
  AND entity=aggregate_kind AND idempotency_key=('omni:v1:'||aggregate_kind||':'||aggregate_id::text||':'||aggregate_revision::text)
  AND ((aggregate_kind='product' AND event_type IN ('product.published','product.updated','product.unpublished','price.changed'))
    OR (aggregate_kind='product_media' AND event_type='product.updated')
    OR (aggregate_kind='variant' AND event_type IN ('price.changed','inventory.changed','inventory.replenished'))
    OR (aggregate_kind='product_package' AND event_type='price.changed')
    OR (aggregate_kind='order' AND event_type IN ('order.created','order.paid','order.refunded'))
    OR (aggregate_kind='payment' AND event_type='payment.updated')
    OR (aggregate_kind='refund' AND event_type='refund.settled')
    OR (aggregate_kind='entitlement' AND event_type IN ('entitlement.granted','entitlement.revoked'))))
) NOT VALID;
ALTER TABLE public.store_audit_log VALIDATE CONSTRAINT store_audit_omni_v1_shape;
CREATE UNIQUE INDEX store_audit_omni_v1_revision_uq
 ON public.store_audit_log(aggregate_kind,aggregate_id,aggregate_revision) WHERE event_type IS NOT NULL;

-- Existing authenticated audit insert policies remain usable for legacy rows only.
ALTER TABLE public.store_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY omni_event_legacy_read ON public.store_audit_log AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING (event_type IS NULL);
CREATE POLICY omni_event_legacy_insert ON public.store_audit_log AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK (event_type IS NULL AND (idempotency_key IS NULL OR idempotency_key NOT LIKE 'omni:v1:%'));
CREATE POLICY omni_event_legacy_update ON public.store_audit_log AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING (event_type IS NULL) WITH CHECK (event_type IS NULL AND (idempotency_key IS NULL OR idempotency_key NOT LIKE 'omni:v1:%'));
CREATE POLICY omni_event_legacy_delete ON public.store_audit_log AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING (event_type IS NULL);

CREATE FUNCTION public.omni_event_immutable_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF OLD.event_type IS NOT NULL OR (TG_OP='UPDATE' AND NEW.event_type IS NOT NULL) THEN
  RAISE EXCEPTION 'OMNI_EVENT_IMMUTABLE' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER omni_event_immutable_v1 BEFORE UPDATE OR DELETE ON public.store_audit_log
 FOR EACH ROW EXECUTE FUNCTION public.omni_event_immutable_v1();

CREATE VIEW public.store_omni_events_v1 WITH (security_invoker=true) AS
 SELECT id AS event_id,event_type,schema_version,aggregate_kind,aggregate_id,aggregate_revision,
 transaction_identity,occurred_at,idempotency_key,event_payload AS payload
 FROM public.store_audit_log WHERE event_type IS NOT NULL;
REVOKE ALL ON public.store_omni_events_v1 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.store_omni_events_v1 TO service_role;

-- The caller is a database trigger, never an API. Per-aggregate lock serializes
-- revision allocation; same-key writes and their event rows commit/rollback together.
CREATE FUNCTION public.omni_append_event_v1(p_kind text,p_id uuid,p_type text,p_payload jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r bigint; k text;
BEGIN
 IF p_id IS NULL OR p_kind IS NULL OR p_type IS NULL OR p_payload IS NULL THEN
  RAISE EXCEPTION 'OMNI_EVENT_INVALID';
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ilwir.omni.v1:'||p_kind||':'||p_id::text,0));
 SELECT coalesce(max(aggregate_revision),0)+1 INTO r FROM public.store_audit_log
 WHERE event_type IS NOT NULL AND aggregate_kind=p_kind AND aggregate_id=p_id;
 k:='omni:v1:'||p_kind||':'||p_id::text||':'||r::text;
 INSERT INTO public.store_audit_log(action,entity,entity_id,idempotency_key,event_type,schema_version,
 aggregate_kind,aggregate_id,aggregate_revision,transaction_identity,occurred_at,event_payload)
 VALUES('omni.event.v1',p_kind,p_id,k,p_type,1,p_kind,p_id,r,
 pg_catalog.pg_current_xact_id()::text,pg_catalog.clock_timestamp(),p_payload);
END $$;

CREATE FUNCTION public.omni_product_events_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE was_public boolean:=false; is_public boolean:=false; row_id uuid; kind text; data jsonb;
BEGIN
 IF TG_OP<>'INSERT' THEN
  was_public:=coalesce(OLD.is_active AND OLD.status::text='published' AND OLD.catalog_visible
    AND OLD.archived_at IS NULL AND OLD.draft_of IS NULL,false);
 END IF;
 IF TG_OP<>'DELETE' THEN
  is_public:=coalesce(NEW.is_active AND NEW.status::text='published' AND NEW.catalog_visible
    AND NEW.archived_at IS NULL AND NEW.draft_of IS NULL,false);
 END IF;
 row_id:=coalesce(NEW.id,OLD.id);
 IF is_public AND NOT was_public THEN kind:='product.published';
 ELSIF was_public AND NOT is_public THEN kind:='product.unpublished';
 ELSIF TG_OP='INSERT' OR TG_OP='DELETE' OR (to_jsonb(NEW)-'updated_at') IS DISTINCT FROM (to_jsonb(OLD)-'updated_at')
 THEN kind:='product.updated';
 ELSE RETURN coalesce(NEW,OLD); END IF;
 -- Only lifecycle/identity data; no raw product description, metadata or media URL.
 data:=jsonb_build_object('product_id',row_id,'catalog_public',is_public,'deleted',TG_OP='DELETE');
 PERFORM public.omni_append_event_v1('product',row_id,kind,data);
 IF TG_OP='UPDATE' AND ROW(NEW.price_cents,NEW.compare_at_price_cents,NEW.currency)
   IS DISTINCT FROM ROW(OLD.price_cents,OLD.compare_at_price_cents,OLD.currency) THEN
  PERFORM public.omni_append_event_v1('product',row_id,'price.changed',
   jsonb_build_object('product_id',row_id,'old_price_cents',OLD.price_cents,'new_price_cents',NEW.price_cents,
    'old_compare_at_price_cents',OLD.compare_at_price_cents,'new_compare_at_price_cents',NEW.compare_at_price_cents,
    'old_currency',OLD.currency,'new_currency',NEW.currency));
 END IF;
 RETURN coalesce(NEW,OLD);
END $$;
CREATE TRIGGER omni_product_events_v1 AFTER INSERT OR UPDATE OR DELETE ON public.products
 FOR EACH ROW EXECUTE FUNCTION public.omni_product_events_v1();

CREATE FUNCTION public.omni_variant_events_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE row_id uuid; v_product_id uuid; old_stock int; new_stock int; old_reserved int; new_reserved int;
BEGIN
 row_id:=coalesce(NEW.id,OLD.id); v_product_id:=coalesce(NEW.product_id,OLD.product_id);
 IF TG_OP='UPDATE' AND NEW.price_cents IS DISTINCT FROM OLD.price_cents THEN
  PERFORM public.omni_append_event_v1('variant',row_id,'price.changed',
   jsonb_build_object('product_id',v_product_id,'variant_id',row_id,'old_price_cents',OLD.price_cents,'new_price_cents',NEW.price_cents));
 END IF;
 IF TG_OP<>'INSERT' THEN old_stock:=OLD.stock; old_reserved:=OLD.reserved; END IF;
 IF TG_OP<>'DELETE' THEN new_stock:=NEW.stock; new_reserved:=NEW.reserved; END IF;
 -- Digital counters are never inventory movements. Physical product lookup
 -- is consistent with the existing stock authority; cascade deletes may have no parent.
 IF NOT EXISTS(SELECT 1 FROM public.products p WHERE p.id=v_product_id AND p.product_kind='physical') THEN
  RETURN coalesce(NEW,OLD);
 END IF;
 IF ROW(old_stock,old_reserved) IS DISTINCT FROM ROW(new_stock,new_reserved) THEN
  PERFORM public.omni_append_event_v1('variant',row_id,'inventory.changed',
   jsonb_build_object('product_id',v_product_id,'variant_id',row_id,'old_stock',old_stock,'new_stock',new_stock,
   'old_reserved',old_reserved,'new_reserved',new_reserved));
  IF TG_OP='UPDATE' AND new_stock>old_stock THEN
   PERFORM public.omni_append_event_v1('variant',row_id,'inventory.replenished',
    jsonb_build_object('product_id',v_product_id,'variant_id',row_id,'old_stock',old_stock,'new_stock',new_stock));
  END IF;
 END IF;
 RETURN coalesce(NEW,OLD);
END $$;
CREATE TRIGGER omni_variant_events_v1 AFTER INSERT OR UPDATE OR DELETE ON public.product_variants
 FOR EACH ROW EXECUTE FUNCTION public.omni_variant_events_v1();

CREATE FUNCTION public.omni_package_events_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.price_cents IS DISTINCT FROM OLD.price_cents THEN
  PERFORM public.omni_append_event_v1('product_package',NEW.id,'price.changed',
   jsonb_build_object('product_id',NEW.product_id,'package_id',NEW.id,'old_price_cents',OLD.price_cents,'new_price_cents',NEW.price_cents));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER omni_package_events_v1 AFTER UPDATE OF price_cents ON public.product_packages
 FOR EACH ROW EXECUTE FUNCTION public.omni_package_events_v1();

CREATE FUNCTION public.omni_media_events_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p uuid;
BEGIN
 IF TG_OP='UPDATE' AND to_jsonb(NEW) IS NOT DISTINCT FROM to_jsonb(OLD) THEN RETURN NEW; END IF;
 -- A media reference move touches both aggregates. Order locks deterministically.
 FOR p IN SELECT DISTINCT x FROM unnest(ARRAY[OLD.product_id,NEW.product_id]) x WHERE x IS NOT NULL ORDER BY x LOOP
  PERFORM public.omni_append_event_v1('product_media',p,'product.updated',
    jsonb_build_object('product_id',p,'media_changed',true));
 END LOOP;
 RETURN coalesce(NEW,OLD);
END $$;
CREATE TRIGGER omni_media_events_v1 AFTER INSERT OR UPDATE OR DELETE ON public.product_images
 FOR EACH ROW EXECUTE FUNCTION public.omni_media_events_v1();

CREATE FUNCTION public.omni_order_events_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE data jsonb;
BEGIN
 -- Quoted commerce orders are the canonical new-order boundary. Legacy/free
 -- paths may emit paid/refunded transitions when actual merchandise lines exist.
 IF NEW.refund_of_order_id IS NOT NULL OR (NEW.commerce_quote IS NULL AND
   NOT EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=NEW.id AND i.variant_id IS NOT NULL)) THEN RETURN NEW; END IF;
 data:=jsonb_build_object('order_id',NEW.id,'status',NEW.status::text,'currency',NEW.currency,'total_cents',NEW.total_cents);
 IF NEW.commerce_quote IS NOT NULL AND (TG_OP='INSERT' OR OLD.commerce_quote IS NULL) THEN
  PERFORM public.omni_append_event_v1('order',NEW.id,'order.created',data);
 END IF;
 IF NEW.status::text='paid' AND (TG_OP='INSERT' OR OLD.status::text IS DISTINCT FROM 'paid')
  AND NOT EXISTS(SELECT 1 FROM public.store_audit_log WHERE aggregate_kind='order' AND aggregate_id=NEW.id AND event_type='order.paid') THEN
  PERFORM public.omni_append_event_v1('order',NEW.id,'order.paid',data);
 END IF;
 IF NEW.status::text='refunded' AND (TG_OP='INSERT' OR OLD.status::text IS DISTINCT FROM 'refunded')
  AND NOT EXISTS(SELECT 1 FROM public.store_audit_log WHERE aggregate_kind='order' AND aggregate_id=NEW.id AND event_type='order.refunded') THEN
  PERFORM public.omni_append_event_v1('order',NEW.id,'order.refunded',data);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER omni_order_events_v1 AFTER INSERT OR UPDATE ON public.orders
 FOR EACH ROW EXECUTE FUNCTION public.omni_order_events_v1();

CREATE FUNCTION public.omni_payment_events_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND ROW(OLD.status,OLD.amount_cents) IS NOT DISTINCT FROM ROW(NEW.status,NEW.amount_cents) THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.orders o WHERE o.id=NEW.order_id AND o.refund_of_order_id IS NULL AND
  (o.commerce_quote IS NOT NULL OR EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND i.variant_id IS NOT NULL))) THEN
  PERFORM public.omni_append_event_v1('payment',NEW.id,'payment.updated',
   jsonb_build_object('payment_id',NEW.id,'order_id',NEW.order_id,'status',NEW.status::text,'amount_cents',NEW.amount_cents));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER omni_payment_events_v1 AFTER INSERT OR UPDATE ON public.payments
 FOR EACH ROW EXECUTE FUNCTION public.omni_payment_events_v1();

CREATE FUNCTION public.omni_refund_events_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='refunded' AND NEW.provider_ref IS NOT NULL AND NEW.settled_at IS NOT NULL AND (TG_OP='INSERT' OR OLD.settled_at IS NULL)
  AND EXISTS(SELECT 1 FROM public.orders o WHERE o.id=NEW.order_id AND o.refund_of_order_id IS NULL AND
    (o.commerce_quote IS NOT NULL OR EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND i.variant_id IS NOT NULL))) THEN
  PERFORM public.omni_append_event_v1('refund',NEW.id,'refund.settled',
   jsonb_build_object('refund_id',NEW.id,'order_id',NEW.order_id,'amount_cents',NEW.amount_cents));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER omni_refund_events_v1 AFTER INSERT OR UPDATE ON public.refund_requests
 FOR EACH ROW EXECUTE FUNCTION public.omni_refund_events_v1();

CREATE FUNCTION public.omni_entitlement_events_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE typ text;
BEGIN
 IF TG_OP='DELETE' AND OLD.status='active' THEN typ:='entitlement.revoked';
 ELSIF TG_OP<>'DELETE' AND NEW.status='active' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN typ:='entitlement.granted';
 ELSIF TG_OP='UPDATE' AND OLD.status='active' AND NEW.status='revoked' THEN typ:='entitlement.revoked';
 ELSE RETURN coalesce(NEW,OLD); END IF;
 PERFORM public.omni_append_event_v1('entitlement',coalesce(NEW.id,OLD.id),typ,
  jsonb_build_object('entitlement_id',coalesce(NEW.id,OLD.id),'product_id',coalesce(NEW.product_id,OLD.product_id),
    'order_id',coalesce(NEW.order_id,OLD.order_id)));
 RETURN coalesce(NEW,OLD);
END $$;
CREATE TRIGGER omni_entitlement_events_v1 AFTER INSERT OR UPDATE OR DELETE ON public.product_entitlements
 FOR EACH ROW EXECUTE FUNCTION public.omni_entitlement_events_v1();

REVOKE ALL ON FUNCTION public.omni_event_immutable_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_append_event_v1(text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_product_events_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_variant_events_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_package_events_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_media_events_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_order_events_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_payment_events_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_refund_events_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_entitlement_events_v1() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
