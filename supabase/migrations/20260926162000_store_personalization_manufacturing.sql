-- D4, UNAPPLIED. After D2/preview161500 and refund-local-settlement102000.
-- Forward-only: never remove a printing marker or re-enable the old restock body.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS manufacturing_tracked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS printing_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS printing_started_by uuid,
  ADD COLUMN IF NOT EXISTS blank_inspected_at timestamptz,
  ADD COLUMN IF NOT EXISTS blank_inspected_by uuid,
  ADD COLUMN IF NOT EXISTS restock_disposition text;

-- SQL-01: 20260906110000 guard_quoted_order_items rejects every item write on
-- a quoted order, which aborted restock/manufacturing/refund settlement. An
-- UPDATE that changes ONLY the D4 bookkeeping columns is exempt here; the
-- guard_store_item_manufacturing trigger below still restricts those columns
-- to the migration-owned RPCs. Everything else is the 20260906 body verbatim.
CREATE OR REPLACE FUNCTION public.guard_quoted_order_items()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _old_order uuid; _new_order uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND
     (to_jsonb(NEW) - ARRAY['manufacturing_tracked','printing_started_at','printing_started_by',
        'blank_inspected_at','blank_inspected_by','restock_disposition'])
     = (to_jsonb(OLD) - ARRAY['manufacturing_tracked','printing_started_at','printing_started_by',
        'blank_inspected_at','blank_inspected_by','restock_disposition']) THEN
    RETURN NEW;
  END IF;
  IF TG_OP <> 'INSERT' THEN _old_order := OLD.order_id; END IF;
  IF TG_OP <> 'DELETE' THEN _new_order := NEW.order_id; END IF;
  -- Same order lock as finalization: an item cannot slip in after its snapshot.
  PERFORM id FROM public.orders WHERE id IN (_old_order, _new_order) ORDER BY id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.orders WHERE id IN (_old_order, _new_order)
    AND (commerce_quote IS NOT NULL OR reservation_expires_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_ITEMS_IMMUTABLE';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

-- All old rows remain unknown. Only insertion after this migration initializes
-- a new pending custom batch; no historical manufacturing state is invented.
CREATE OR REPLACE FUNCTION public.guard_store_item_manufacturing()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE _status text; _kind text; _owner name;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.printing_started_at IS NOT NULL OR NEW.printing_started_by IS NOT NULL
       OR NEW.blank_inspected_at IS NOT NULL OR NEW.blank_inspected_by IS NOT NULL
       OR NEW.restock_disposition IS NOT NULL THEN
      RAISE EXCEPTION 'MANUFACTURING_STATE_NOT_INSERTABLE';
    END IF;
    SELECT p.product_kind INTO _kind FROM public.product_variants v
      JOIN public.products p ON p.id = v.product_id WHERE v.id = NEW.variant_id;
    NEW.manufacturing_tracked := false;
    IF NEW.customer_input_snapshot IS NOT NULL THEN
      SELECT status::text INTO _status FROM public.orders WHERE id = NEW.order_id FOR UPDATE;
      IF _status IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'CUSTOM_BATCH_REQUIRES_PENDING_ORDER'; END IF;
    ELSIF _kind = 'physical' THEN
      SELECT status::text INTO _status FROM public.orders WHERE id = NEW.order_id FOR UPDATE;
    END IF;
    NEW.manufacturing_tracked := coalesce(_kind = 'physical' AND _status = 'pending', false);
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.printing_started_at IS NOT NULL OR OLD.blank_inspected_at IS NOT NULL
       OR OLD.restock_disposition IS NOT NULL THEN RAISE EXCEPTION 'MANUFACTURING_HISTORY_IMMUTABLE'; END IF;
    RETURN OLD;
  END IF;
  IF ROW(NEW.order_id, NEW.variant_id, NEW.quantity, NEW.unit_price_cents,
         NEW.product_title, NEW.variant_label, NEW.package_snapshot, NEW.line_key, NEW.customer_input_snapshot)
     IS DISTINCT FROM
     ROW(OLD.order_id, OLD.variant_id, OLD.quantity, OLD.unit_price_cents,
         OLD.product_title, OLD.variant_label, OLD.package_snapshot, OLD.line_key, OLD.customer_input_snapshot) THEN
    RAISE EXCEPTION 'ORDER_LINE_IMMUTABLE';
  END IF;
  IF NEW.manufacturing_tracked IS DISTINCT FROM OLD.manufacturing_tracked
     OR (OLD.printing_started_at IS NOT NULL AND
       ROW(NEW.printing_started_at, NEW.printing_started_by) IS DISTINCT FROM ROW(OLD.printing_started_at, OLD.printing_started_by))
     OR (OLD.blank_inspected_at IS NOT NULL AND
       ROW(NEW.blank_inspected_at, NEW.blank_inspected_by) IS DISTINCT FROM ROW(OLD.blank_inspected_at, OLD.blank_inspected_by))
     OR (OLD.restock_disposition IS NOT NULL AND NEW.restock_disposition IS DISTINCT FROM OLD.restock_disposition) THEN
    RAISE EXCEPTION 'MANUFACTURING_HISTORY_IMMUTABLE';
  END IF;
  IF ROW(NEW.printing_started_at, NEW.printing_started_by, NEW.blank_inspected_at,
         NEW.blank_inspected_by, NEW.restock_disposition) IS DISTINCT FROM
     ROW(OLD.printing_started_at, OLD.printing_started_by, OLD.blank_inspected_at,
         OLD.blank_inspected_by, OLD.restock_disposition) THEN
    -- Invoker trigger: a direct service-role/table PATCH cannot forge an action.
    -- Only the migration-owned SECURITY DEFINER RPCs run as this owner.
    SELECT pg_get_userbyid(proowner) INTO _owner FROM pg_proc
      WHERE oid = 'public.record_store_item_manufacturing(uuid,uuid,text,boolean,boolean,boolean)'::regprocedure;
    IF current_user IS DISTINCT FROM _owner THEN RAISE EXCEPTION 'MANUFACTURING_RPC_REQUIRED'; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_store_item_manufacturing() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_store_item_manufacturing ON public.order_items;
CREATE TRIGGER guard_store_item_manufacturing BEFORE INSERT OR UPDATE OR DELETE ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.guard_store_item_manufacturing();

-- D2 configuration validation belongs to commercial writes, not manufacturing
-- metadata updates: a catalogue revision must not invalidate an old paid kit.
DROP TRIGGER IF EXISTS guard_store_order_line_configuration ON public.order_items;
CREATE TRIGGER guard_store_order_line_configuration
BEFORE INSERT OR UPDATE OF variant_id, line_key, customer_input_snapshot ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.guard_store_order_line_configuration();

CREATE OR REPLACE FUNCTION public.record_store_item_manufacturing(
  _actor uuid, _item_id uuid, _action text,
  _unused boolean DEFAULT false, _unprinted boolean DEFAULT false, _sellable boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE _order_id uuid; _order public.orders%ROWTYPE; _item public.order_items%ROWTYPE; _line jsonb;
BEGIN
  IF _actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles
    WHERE user_id = _actor AND role::text IN ('admin','super_admin','store_manager')) THEN
    RAISE EXCEPTION 'MANUFACTURING_FORBIDDEN';
  END IF;
  IF _action IS NULL OR _action NOT IN ('start_printing','inspect_blank') THEN RAISE EXCEPTION 'MANUFACTURING_ACTION_INVALID'; END IF;
  SELECT order_id INTO _order_id FROM public.order_items WHERE id = _item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_ITEM_NOT_FOUND'; END IF;
  -- Parent -> items -> variants: same order as settlement/restock. Parent lock
  -- serializes refund claims too; independent-session target proof is required.
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  SELECT * INTO _item FROM public.order_items WHERE id = _item_id AND order_id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_ITEM_NOT_FOUND'; END IF;
  IF _action = 'start_printing' AND _item.printing_started_at IS NOT NULL THEN
    RETURN jsonb_build_object('already',true,'action',_action,'item_id',_item.id);
  END IF;
  IF _action = 'inspect_blank' AND _item.blank_inspected_at IS NOT NULL THEN
    RETURN jsonb_build_object('already',true,'action',_action,'item_id',_item.id);
  END IF;
  IF NOT _item.manufacturing_tracked OR
     (_item.customer_input_snapshot IS NOT NULL AND
      _item.customer_input_snapshot->>'restock_policy' IS DISTINCT FROM 'blank_only_v1') THEN
    RAISE EXCEPTION 'MANUFACTURING_STATE_UNKNOWN';
  END IF;
  IF _order.status::text NOT IN ('paid','packed') OR coalesce(_order.stock_restored,false)
     OR _item.restock_disposition IS NOT NULL OR EXISTS (SELECT 1 FROM public.refund_requests
       WHERE order_id = _order_id AND status IN ('processing','UNVERIFIED','refunded')) THEN
    RAISE EXCEPTION 'MANUFACTURING_ORDER_NOT_ELIGIBLE';
  END IF;
  SELECT line INTO _line FROM jsonb_array_elements(_order.commerce_quote->'lines') line
    WHERE line->>'variant_id' = _item.variant_id::text AND coalesce(line->>'line_key','') = _item.line_key;
  IF _line IS NULL OR _line->>'product_kind' IS DISTINCT FROM 'physical'
     OR nullif(_line->'customization','null'::jsonb) IS DISTINCT FROM _item.customer_input_snapshot
     OR (_line->>'quantity')::integer IS DISTINCT FROM _item.quantity THEN
    RAISE EXCEPTION 'MANUFACTURING_SNAPSHOT_MISMATCH';
  END IF;
  IF _item.printing_started_at IS NOT NULL THEN RAISE EXCEPTION 'PRINTED_ITEM_NOT_RESTOCKABLE'; END IF;
  IF _action = 'start_printing' THEN
    IF _item.blank_inspected_at IS NOT NULL THEN RAISE EXCEPTION 'ITEM_ALREADY_INSPECTED_FOR_RETURN'; END IF;
    IF coalesce(_item.customer_input_snapshot->'values'->>'personalization_mode','')
       NOT IN ('number_only','name_number') THEN
      RAISE EXCEPTION 'MANUFACTURING_PRINT_MODE_UNSUPPORTED';
    END IF;
    UPDATE public.order_items SET printing_started_at = now(), printing_started_by = _actor WHERE id = _item_id;
  ELSE
    IF _unused IS DISTINCT FROM true OR _unprinted IS DISTINCT FROM true OR _sellable IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'BLANK_INSPECTION_ATTESTATION_REQUIRED';
    END IF;
    UPDATE public.order_items SET blank_inspected_at = now(), blank_inspected_by = _actor WHERE id = _item_id;
  END IF;
  INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after)
    VALUES (_actor,'manufacturing.' || _action,'order',_order_id,
      jsonb_build_object('item_id',_item_id,'printing_started_at',_item.printing_started_at,'blank_inspected_at',_item.blank_inspected_at),
      jsonb_build_object('item_id',_item_id,'quantity',_item.quantity,'action',_action,
        'unused',_unused,'unprinted',_unprinted,'sellable',_sellable));
  RETURN jsonb_build_object('already',false,'action',_action,'item_id',_item_id);
END $$;
REVOKE ALL ON FUNCTION public.record_store_item_manufacturing(uuid,uuid,text,boolean,boolean,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_store_item_manufacturing(uuid,uuid,text,boolean,boolean,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.restock_order_items(_order_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE _order public.orders%ROWTYPE; _item record; _line jsonb; _reason text;
  _restored integer := 0; _deltas jsonb := '{}'::jsonb; _delta record;
BEGIN
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF coalesce(_order.stock_restored,false) THEN RETURN 0; END IF;
  PERFORM 1 FROM public.order_items WHERE order_id = _order_id ORDER BY id FOR UPDATE;
  -- Lines already dispositioned by an earlier call are final (the manufacturing
  -- guard makes restock_disposition write-once); only undecided lines remain.
  FOR _item IN SELECT oi.*, p.product_kind, p.preorder, pv.stock
    FROM public.order_items oi JOIN public.product_variants pv ON pv.id = oi.variant_id
    JOIN public.products p ON p.id = pv.product_id
    WHERE oi.order_id = _order_id AND oi.restock_disposition IS NULL ORDER BY oi.id
  LOOP
    _reason := NULL;
    SELECT line INTO _line FROM jsonb_array_elements(_order.commerce_quote->'lines') line
      WHERE line->>'variant_id' = _item.variant_id::text
        AND coalesce(line->>'line_key','') = _item.line_key;
    IF _line IS NOT NULL THEN
      IF _line->>'inventory_policy' IS DISTINCT FROM 'stock' THEN _reason := 'not_stock_backed'; END IF;
      IF nullif(_line->'customization','null'::jsonb) IS DISTINCT FROM _item.customer_input_snapshot OR
         (_line->>'quantity')::integer IS DISTINCT FROM _item.quantity OR
         (_line->>'unit_price_cents')::integer IS DISTINCT FROM _item.unit_price_cents THEN
        _reason := 'snapshot_mismatch';
      END IF;
    ELSIF _item.customer_input_snapshot IS NOT NULL THEN _reason := 'snapshot_missing';
    ELSIF _order.commerce_quote IS NOT NULL THEN _reason := 'snapshot_missing';
    ELSIF coalesce(_item.preorder,false) OR coalesce(_item.product_kind,'') <> 'physical' THEN _reason := 'not_stock_backed';
    END IF;
    IF _item.stock IS NULL THEN _reason := 'unlimited_stock'; END IF;
    -- SQL-02: fail closed only for personalized lines. Plain stock lines keep
    -- the 20260923 restock behaviour and never need a blank inspection.
    IF _item.customer_input_snapshot IS NOT NULL THEN
      IF _item.printing_started_at IS NOT NULL THEN _reason := 'printing_started';
      ELSIF NOT _item.manufacturing_tracked OR
        _item.customer_input_snapshot->>'restock_policy' IS DISTINCT FROM 'blank_only_v1' THEN
        _reason := 'manufacturing_unknown';
      ELSIF _item.blank_inspected_at IS NULL OR _item.blank_inspected_by IS NULL THEN
        _reason := 'inspection_required';
      END IF;
    END IF;
    IF _reason IS NULL THEN
      _deltas := jsonb_set(_deltas, ARRAY[_item.variant_id::text],
        to_jsonb(coalesce((_deltas->>_item.variant_id::text)::integer,0) + _item.quantity));
      _restored := _restored + 1;
    END IF;
    UPDATE public.order_items SET restock_disposition = coalesce(_reason,'restored') WHERE id = _item.id;
  END LOOP;
  -- Separate commercial lines share one physical delta, acquired in SKU order.
  FOR _delta IN SELECT key,value::integer AS quantity FROM jsonb_each_text(_deltas) ORDER BY key LOOP
    UPDATE public.product_variants SET stock = stock + _delta.quantity
      WHERE id = _delta.key::uuid AND stock IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'RESTOCK_VARIANT_CHANGED'; END IF;
  END LOOP;
  -- MONEY-07: an uninspected personalized blank must not latch the order as
  -- restored; the latch stays open so the held units are never silently lost.
  UPDATE public.orders SET stock_restored = true WHERE id = _order_id
    AND NOT EXISTS (SELECT 1 FROM public.order_items
      WHERE order_id = _order_id AND restock_disposition = 'inspection_required');
  RETURN _restored;
END $$;
REVOKE ALL ON FUNCTION public.restock_order_items(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restock_order_items(uuid) TO service_role;

DO $$ BEGIN
  IF (SELECT proowner FROM pg_proc WHERE oid = 'public.restock_order_items(uuid)'::regprocedure)
    IS DISTINCT FROM (SELECT proowner FROM pg_proc WHERE oid =
      'public.record_store_item_manufacturing(uuid,uuid,text,boolean,boolean,boolean)'::regprocedure) THEN
    RAISE EXCEPTION 'MANUFACTURING_FUNCTION_OWNER_MISMATCH';
  END IF;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
