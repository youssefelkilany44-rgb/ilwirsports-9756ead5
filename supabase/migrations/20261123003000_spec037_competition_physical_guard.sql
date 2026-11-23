-- Spec 037: finance/competition receipts are never parcels.
-- Additive guard: refuses new physical workflow actions; leaves existing orders,
-- payments, entitlement state, and inventory unchanged.
-- Mixed baskets require a separate reviewed shipment, not a generic order move.
SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.spec037_refuse_competition_parcel_transition()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET row_security = off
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
    AND EXISTS (
      SELECT 1 FROM public.order_entitlements oe WHERE oe.order_id = NEW.id
    )
  THEN
    RAISE EXCEPTION 'SPEC037_COMPETITION_NOT_A_PARCEL'
      USING ERRCODE = 'P0001',
        HINT = 'Competition entitlement purchases, including mixed baskets, require a separate verified merchandise process.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.spec037_refuse_competition_parcel_transition()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS spec037_competition_parcel_update_guard ON public.orders;
CREATE TRIGGER spec037_competition_parcel_update_guard
AFTER UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.spec037_refuse_competition_parcel_transition();

-- Every new competition binding writes a new version of its parent order row.
-- This is deliberate: concurrent parcel status updates on that same row must
-- conflict even with REPEATABLE READ's fixed snapshot (40001 serialization
-- failure), not only wait on a SELECT FOR UPDATE lock and read stale children.
-- Only updated_at changes. Existing order triggers preserve paid/commission
-- fields when status and the commerce quote are unchanged.
CREATE OR REPLACE FUNCTION public.spec037_guard_competition_entitlement_insert()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET row_security = off
AS $$
DECLARE
  v_order public.orders;
BEGIN
  UPDATE public.orders
     SET updated_at = now()
   WHERE id = NEW.order_id
  RETURNING * INTO v_order;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'SPEC037_ENTITLEMENT_ORDER_MISSING'
      USING ERRCODE = '23503';
  END IF;

  IF (
       v_order.status NOT IN ('pending', 'pending_review', 'paid')
       OR v_order.production_locked_at IS NOT NULL
       OR v_order.tracking_number IS NOT NULL
       OR v_order.carrier IS NOT NULL
       OR v_order.tracking_url IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'SPEC037_ENTITLEMENT_AFTER_PARCEL'
      USING ERRCODE = 'P0001',
        HINT = 'Cannot attach a competition entitlement to an order with physical parcel fulfillment.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.spec037_guard_competition_entitlement_insert()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS spec037_entitlement_insert_guard ON public.order_entitlements;
CREATE TRIGGER spec037_entitlement_insert_guard
AFTER INSERT ON public.order_entitlements
FOR EACH ROW EXECUTE FUNCTION public.spec037_guard_competition_entitlement_insert();
