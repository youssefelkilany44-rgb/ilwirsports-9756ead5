-- Migration M2: Order production lock (Spec 028 D4 / data-model.md §M2)
SET lock_timeout = '5s';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS production_locked_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS production_locked_by uuid NULL;

COMMENT ON COLUMN public.orders.production_locked_at IS 'Spec 028 D4: manufacturing/printing locked; additive, no enum change';
COMMENT ON COLUMN public.orders.production_locked_by IS 'Spec 028 D4: admin user who set production lock';

CREATE OR REPLACE FUNCTION public.admin_set_order_production_lock(
  p_actor uuid,
  p_order_id uuid,
  p_locked boolean,
  p_note text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.orders;
  v_actor uuid;
BEGIN
  IF p_actor IS NULL OR p_actor = '00000000-0000-0000-0000-000000000000'::uuid THEN
    RAISE EXCEPTION 'ACTOR_REQUIRED' USING ERRCODE = '22023';
  END IF;
  IF p_locked IS NULL THEN
    RAISE EXCEPTION 'LOCKED_REQUIRED' USING ERRCODE = '22023';
  END IF;
  v_actor := p_actor;

  IF p_locked THEN
    UPDATE public.orders
       SET production_locked_at = now(),
           production_locked_by = v_actor,
           updated_at = now()
     WHERE id = p_order_id
       AND status = 'paid'::public.order_status
       AND production_locked_at IS NULL
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.orders
       SET production_locked_at = NULL,
           production_locked_by = NULL,
           updated_at = now()
     WHERE id = p_order_id
       AND status = 'paid'::public.order_status
       AND production_locked_at IS NOT NULL
    RETURNING * INTO v_row;
  END IF;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'order_lock_conflict' USING ERRCODE = 'P0001',
      HINT = 'Order must be paid and currently in the opposite lock state';
  END IF;

  -- Audit: copy the admin_audit_log insert used inside admin_update_payment_rail (Q13)
  INSERT INTO public.admin_audit_log (
    actor_id,
    action,
    resource_type,
    resource_id,
    metadata
  ) VALUES (
    v_actor,
    CASE WHEN p_locked THEN 'order.production_lock' ELSE 'order.production_unlock' END,
    'orders',
    p_order_id::text,
    jsonb_build_object(
      'order_id', p_order_id,
      'locked', p_locked,
      'note', p_note
    )
  );

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_order_production_lock(
  p_order_id uuid,
  p_locked boolean,
  p_note text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN public.admin_set_order_production_lock(
    auth.uid(),
    p_order_id,
    p_locked,
    p_note
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_order_production_lock(uuid, uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_order_production_lock(uuid, uuid, boolean, text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_set_order_production_lock(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_order_production_lock(uuid, boolean, text) TO service_role;
