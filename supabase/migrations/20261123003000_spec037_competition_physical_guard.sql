-- Spec 037 / FR-037-02 — atomic competition-vs-parcel fulfillment boundary.
-- Safety: additive trigger only; no production data migration or rewriting old
-- orders, entitlements, shipments, or inventory. Apply only after PG tests and
-- independent security review. Historical inconsistencies remain inspectable.
SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.spec037_order_has_physical_line(p_order_id uuid)
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.order_items oi
      JOIN public.product_variants pv ON pv.id = oi.variant_id
      JOIN public.products p ON p.id = pv.product_id
     WHERE oi.order_id = p_order_id
       AND p.product_kind = 'physical'
  )
$$;
REVOKE ALL ON FUNCTION public.spec037_order_has_physical_line(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.spec037_refuse_competition_parcel_transition()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF (
      (NEW.status IS DISTINCT FROM OLD.status
        AND NEW.status IN ('packed', 'shipped', 'delivered'))
      OR (OLD.production_locked_at IS NULL AND NEW.production_locked_at IS NOT NULL)
      OR (NEW.tracking_number IS DISTINCT FROM OLD.tracking_number AND NEW.tracking_number IS NOT NULL)
      OR (NEW.carrier IS DISTINCT FROM OLD.carrier AND NEW.carrier IS NOT NULL)
      OR (NEW.tracking_url IS DISTINCT FROM OLD.tracking_url AND NEW.tracking_url IS NOT NULL)
    )
    AND EXISTS (SELECT 1 FROM public.order_entitlements oe WHERE oe.order_id = NEW.id)
    AND NOT public.spec037_order_has_physical_line(NEW.id)
  THEN
    RAISE EXCEPTION 'SPEC037_COMPETITION_NOT_A_PARCEL'
      USING ERRCODE = 'P0001',
        HINT = 'Competition entitlements without physical merchandise cannot be packed or shipped.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.spec037_refuse_competition_parcel_transition() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS spec037_competition_parcel_update_guard ON public.orders;
CREATE TRIGGER spec037_competition_parcel_update_guard
BEFORE UPDATE OF status, production_locked_at, tracking_number, carrier, tracking_url
ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.spec037_refuse_competition_parcel_transition();

-- Child inserts and removal of the final physical line acquire the parent row
-- lock as a serialization point. Thus a concurrent insert/delete cannot make a
-- physical transition valid for one transaction and invalid for another.
CREATE OR REPLACE FUNCTION public.spec037_guard_competition_entitlement_insert()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id FOR NO KEY UPDATE;
  IF v_order.id IS NOT NULL
     AND (
       v_order.status IN ('packed', 'shipped', 'delivered')
       OR v_order.production_locked_at IS NOT NULL
       OR v_order.tracking_number IS NOT NULL
       OR v_order.carrier IS NOT NULL
       OR v_order.tracking_url IS NOT NULL
     )
     AND NOT public.spec037_order_has_physical_line(NEW.order_id)
  THEN
    RAISE EXCEPTION 'SPEC037_ENTITLEMENT_AFTER_PARCEL'
      USING ERRCODE = 'P0001',
        HINT = 'Cannot attach an entitlement to a parcel state without physical merchandise.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.spec037_guard_competition_entitlement_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS spec037_entitlement_insert_guard ON public.order_entitlements;
CREATE TRIGGER spec037_entitlement_insert_guard
AFTER INSERT OR UPDATE OF order_id ON public.order_entitlements
FOR EACH ROW EXECUTE FUNCTION public.spec037_guard_competition_entitlement_insert();

CREATE OR REPLACE FUNCTION public.spec037_guard_physical_line_removal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = OLD.order_id FOR NO KEY UPDATE;
  IF v_order.id IS NOT NULL
     AND (
       v_order.status IN ('packed', 'shipped', 'delivered')
       OR v_order.production_locked_at IS NOT NULL
       OR v_order.tracking_number IS NOT NULL
       OR v_order.carrier IS NOT NULL
       OR v_order.tracking_url IS NOT NULL
     )
     AND EXISTS (SELECT 1 FROM public.order_entitlements oe WHERE oe.order_id = OLD.order_id)
     AND NOT public.spec037_order_has_physical_line(OLD.order_id)
  THEN
    RAISE EXCEPTION 'SPEC037_LAST_PHYSICAL_LINE_REMOVAL'
      USING ERRCODE = 'P0001',
        HINT = 'Cannot remove the last shippable item from a mixed competition parcel.';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.spec037_guard_physical_line_removal() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS spec037_physical_line_removal_guard ON public.order_items;
CREATE TRIGGER spec037_physical_line_removal_guard
AFTER DELETE OR UPDATE OF variant_id, order_id ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.spec037_guard_physical_line_removal();
