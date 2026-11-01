-- Product payment rails: preserve the existing products audit trigger and make
-- its required actor/action part of the same transaction as the mutation.
-- Depends on 20261017092000_store_safe_delete_and_audit.sql and M4.
SET lock_timeout = '8s';

-- A paid active product needs a rail even when its price comes from a variant.
-- Variant writers lock the parent so that at READ COMMITTED the subsequent
-- product/variant checks observe the previous writer before proceeding.
CREATE OR REPLACE FUNCTION public.guard_paid_product_rails()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'product_rails_read_committed_required' USING ERRCODE = '25000';
  END IF;
  IF NEW.is_active AND NOT (
    coalesce((NEW.payment_rails->>'hitpay')::boolean, false)
    OR coalesce((NEW.payment_rails->>'whatsapp')::boolean, false)
    OR coalesce((NEW.payment_rails->>'duitnow')::boolean, false)
  ) AND (
    NEW.price_cents > 0 OR (TG_OP = 'UPDATE' AND EXISTS (
      SELECT 1 FROM public.product_variants v
      WHERE v.product_id = NEW.id AND v.price_cents > 0
    ))
  ) THEN
    RAISE EXCEPTION 'product_needs_a_rail' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_paid_variant_rails()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_active boolean;
  v_price integer;
  v_rails jsonb;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'product_rails_read_committed_required' USING ERRCODE = '25000';
  END IF;
  -- UPDATE already holds the variant row; a parent-first writer may hold the
  -- product while waiting for that variant. Never wait in the opposite order.
  BEGIN
    SELECT p.is_active, p.price_cents, p.payment_rails INTO v_active, v_price, v_rails
    FROM public.products p
    WHERE p.id = NEW.product_id FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION '[product_busy] Product is being edited — retry the variant change.'
      USING ERRCODE = '55P03';
  END;
  -- Fail closed if the parent is absent or not yet visible. The FK alone can
  -- otherwise wait for a concurrent insert after this check has run.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'product_not_found' USING ERRCODE = '23503';
  END IF;
  IF v_active AND coalesce(NEW.price_cents, v_price, 0) > 0
     AND NOT (coalesce((v_rails->>'hitpay')::boolean, false)
       OR coalesce((v_rails->>'whatsapp')::boolean, false)
       OR coalesce((v_rails->>'duitnow')::boolean, false)) THEN
    RAISE EXCEPTION 'product_needs_a_rail' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_paid_product_rails() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_paid_variant_rails() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_paid_product_rails ON public.products;
CREATE TRIGGER guard_paid_product_rails BEFORE INSERT OR UPDATE OF price_cents, is_active, payment_rails
ON public.products FOR EACH ROW EXECUTE FUNCTION public.guard_paid_product_rails();

DROP TRIGGER IF EXISTS guard_paid_variant_rails ON public.product_variants;
CREATE TRIGGER guard_paid_variant_rails BEFORE INSERT OR UPDATE OF product_id, price_cents
ON public.product_variants FOR EACH ROW EXECUTE FUNCTION public.guard_paid_variant_rails();

CREATE OR REPLACE FUNCTION public.admin_set_product_payment_rails_atomic(
  p_actor uuid,
  p_product_id uuid,
  p_rails jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_kind text;
  v_price integer;
  v_active boolean;
  v_previous_operation text;
  v_audit_key text := 'product-rails:' || gen_random_uuid()::text;
BEGIN
  IF p_actor IS NULL OR NOT coalesce((public.has_role(p_actor, 'admin'::public.app_role)
    OR public.has_role(p_actor, 'super_admin'::public.app_role)
    OR public.has_role(p_actor, 'store_manager'::public.app_role)), false) THEN
    RAISE EXCEPTION 'PRODUCT_STAFF_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'product_rails_read_committed_required' USING ERRCODE = '25000';
  END IF;
  IF p_rails IS NULL OR jsonb_typeof(p_rails) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_rails->'hitpay') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_rails->'whatsapp') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_rails->'duitnow') IS DISTINCT FROM 'boolean'
     OR p_rails - 'hitpay' - 'whatsapp' - 'duitnow' <> '{}'::jsonb THEN
    RAISE EXCEPTION 'PRODUCT_RAILS_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT p.product_kind, p.price_cents, p.is_active INTO v_kind, v_price, v_active
  FROM public.products p WHERE p.id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'product_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_kind = 'power_up' AND p_rails <> '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb THEN
    RAISE EXCEPTION 'rail_not_allowed_for_domain' USING ERRCODE = '22023';
  END IF;
  IF v_active AND (v_price > 0 OR EXISTS (
    SELECT 1 FROM public.product_variants v WHERE v.product_id = p_product_id AND v.price_cents > 0
  )) AND NOT ((p_rails->>'hitpay')::boolean
    OR (p_rails->>'whatsapp')::boolean OR (p_rails->>'duitnow')::boolean) THEN
    RAISE EXCEPTION 'product_needs_a_rail' USING ERRCODE = '22023';
  END IF;

  v_previous_operation := current_setting('ilwir.store_mutation', true);
  PERFORM set_config('ilwir.store_mutation', jsonb_build_object(
    'product_id', p_product_id, 'actor', p_actor,
    'action', 'store.product_payment_rails_updated', 'idempotency_key', v_audit_key
  )::text, true);
  UPDATE public.products SET payment_rails = p_rails WHERE id = p_product_id;
  PERFORM set_config('ilwir.store_mutation', coalesce(v_previous_operation, ''), true);

  -- A missing or altered trigger cannot turn an unaudited update into success.
  IF NOT EXISTS (SELECT 1 FROM public.store_audit_log a
    WHERE a.idempotency_key = v_audit_key AND a.actor = p_actor
      AND a.action = 'store.product_payment_rails_updated' AND a.entity_id = p_product_id) THEN
    RAISE EXCEPTION 'product_rails_audit_missing';
  END IF;
  RETURN jsonb_build_object('ok', true, 'product_id', p_product_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_product_payment_rails_atomic(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_product_payment_rails_atomic(uuid, uuid, jsonb) TO service_role;
