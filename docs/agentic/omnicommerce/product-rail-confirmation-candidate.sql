-- R5 product rail revision and durable confirmation. Candidate: Agent05 allocates version.
-- Requires hitpay_config_revision_v1 and omni_product_request column (223400).
BEGIN;
SET LOCAL lock_timeout='8s';
SET LOCAL statement_timeout='30s';
CREATE FUNCTION public.admin_product_rail_snapshot_v1(p_product_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('product_id',p.id,'revision',md5(jsonb_build_array(p.xmin::text,p.payment_rails,p.is_active,p.product_kind,p.delivery_method,p.price_cents,
  (SELECT coalesce(jsonb_agg(jsonb_build_array(v.id,v.xmin::text,v.price_cents) ORDER BY v.id),'[]'::jsonb) FROM public.product_variants v WHERE v.product_id=p.id),
  (SELECT coalesce(jsonb_agg(jsonb_build_array(k.id,k.xmin::text,k.price_cents) ORDER BY k.id),'[]'::jsonb) FROM public.product_packages k WHERE k.product_id=p.id))::text),
 'configuration_revision',public.hitpay_config_revision_v1(),'active',p.is_active,
 'paid',p.price_cents>0 OR EXISTS(SELECT 1 FROM public.product_variants v WHERE v.product_id=p.id AND v.price_cents>0) OR EXISTS(SELECT 1 FROM public.product_packages k WHERE k.product_id=p.id AND k.price_cents>0),
 'boost',coalesce(p.product_kind='power_up' OR p.delivery_method='account_unlock',false),'saved',p.payment_rails)
 FROM public.products p WHERE p.id=p_product_id;
$$;
REVOKE ALL ON FUNCTION public.admin_product_rail_snapshot_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_product_rail_snapshot_v1(uuid) TO service_role;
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
  RETURN jsonb_build_object('ok', true, 'product_id', p_product_id, 'audit_id', (SELECT id FROM public.store_audit_log WHERE idempotency_key=v_audit_key));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_product_payment_rails_atomic(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_set_product_payment_rails_atomic(uuid, uuid, jsonb) FROM service_role;

CREATE FUNCTION public.admin_confirm_product_payment_rails_v1(p_actor uuid,p_product_id uuid,p_rails jsonb,p_revision text,p_configuration_revision text,p_key text,p_effective jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k text:='product-rails:v1:'||p_key; req jsonb; a public.store_audit_log%ROWTYPE; snap jsonb; receipt jsonb; cfg public.hitpay_settings%ROWTYPE; rail text; usable boolean:=false; after_rev text;
BEGIN
 IF p_actor IS NULL OR NOT coalesce(public.has_role(p_actor,'admin'::public.app_role) OR public.has_role(p_actor,'store_manager'::public.app_role),false) THEN RAISE EXCEPTION 'PRODUCT_STAFF_REQUIRED' USING ERRCODE='42501'; END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'read_committed_required'; END IF;
 IF p_key IS NULL OR p_key !~ '^[a-f0-9]{64}$' OR p_revision IS NULL OR p_revision !~ '^[a-f0-9]{32}$' OR p_configuration_revision IS NULL OR p_configuration_revision !~ '^[a-f0-9]{32}$' THEN RAISE EXCEPTION 'invalid_revision_or_key'; END IF;
 IF jsonb_typeof(p_rails) IS DISTINCT FROM 'object' OR jsonb_typeof(p_effective) IS DISTINCT FROM 'object' OR p_rails-'hitpay'-'whatsapp'-'duitnow'<>'{}'::jsonb OR p_effective-'hitpay'-'whatsapp'-'duitnow'<>'{}'::jsonb THEN RAISE EXCEPTION 'invalid_rails'; END IF;
 FOREACH rail IN ARRAY ARRAY['hitpay','whatsapp','duitnow'] LOOP
  IF jsonb_typeof(p_rails->rail) IS DISTINCT FROM 'boolean' OR jsonb_typeof(p_effective->rail) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid_rails'; END IF;
 END LOOP;
 req:=jsonb_build_object('rails',p_rails,'revision',p_revision,'configuration_revision',p_configuration_revision);
 PERFORM pg_advisory_xact_lock(hashtextextended(k,0));
 SELECT * INTO a FROM public.store_audit_log WHERE idempotency_key=k;
 IF FOUND THEN
  IF a.actor IS DISTINCT FROM p_actor OR a.entity_id IS DISTINCT FROM p_product_id OR a.action IS DISTINCT FROM 'store.product_payment_rails_updated' OR a.omni_product_request->'request' IS DISTINCT FROM req THEN RAISE EXCEPTION 'operation_key_conflict'; END IF;
  RETURN jsonb_build_object('audit_id',a.id,'replayed',true,'revision',a.omni_product_request->>'after_revision');
 END IF;
 LOCK TABLE public.hitpay_secret_meta IN SHARE MODE;
 LOCK TABLE public.hitpay_settings IN SHARE MODE;
 -- Package price changes are not all parent-locked; fence their writes during confirmation.
 LOCK TABLE public.product_packages IN SHARE MODE;
 PERFORM 1 FROM public.products WHERE id=p_product_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'product_not_found'; END IF;
 snap:=public.admin_product_rail_snapshot_v1(p_product_id);
 IF snap->>'revision' IS DISTINCT FROM p_revision OR snap->>'configuration_revision' IS DISTINCT FROM p_configuration_revision THEN RAISE EXCEPTION 'stale_preview'; END IF;
 IF (snap->>'boost')::boolean AND p_rails<>'{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb THEN RAISE EXCEPTION 'rail_not_allowed_for_domain'; END IF;
 SELECT * INTO cfg FROM public.hitpay_settings WHERE id=1;
 FOREACH rail IN ARRAY ARRAY['hitpay','whatsapp','duitnow'] LOOP
  IF (p_rails->>rail)::boolean AND (p_effective->>rail)::boolean AND (CASE rail WHEN 'hitpay' THEN coalesce(cfg.hitpay_enabled,true) WHEN 'whatsapp' THEN coalesce(cfg.whatsapp_enabled,false) ELSE coalesce(cfg.duitnow_enabled,true) END) AND coalesce((cfg.domain_rules->'store'->>rail)::boolean,true) AND (NOT (snap->>'boost')::boolean OR rail='hitpay') THEN usable:=true; END IF;
 END LOOP;
 IF (snap->>'active')::boolean AND (snap->>'paid')::boolean AND NOT usable THEN RAISE EXCEPTION 'product_needs_effective_rail'; END IF;
 receipt:=public.admin_set_product_payment_rails_atomic(p_actor,p_product_id,p_rails);
 after_rev:=public.admin_product_rail_snapshot_v1(p_product_id)->>'revision';
 UPDATE public.store_audit_log SET idempotency_key=k,omni_product_request=jsonb_build_object('request',req,'after_revision',after_rev) WHERE id=(receipt->>'audit_id')::uuid AND actor=p_actor AND entity_id=p_product_id AND action='store.product_payment_rails_updated';
 IF NOT FOUND THEN RAISE EXCEPTION 'product_rails_audit_missing'; END IF;
 RETURN jsonb_build_object('audit_id',receipt->>'audit_id','replayed',false,'revision',after_rev);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_confirm_product_payment_rails_v1(uuid,uuid,jsonb,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_confirm_product_payment_rails_v1(uuid,uuid,jsonb,text,text,text,jsonb) TO service_role;
-- Reject direct table and generic product-RPC preference changes. The old
-- implementation is now owner-only and called solely by the fenced wrapper.
CREATE FUNCTION public.guard_product_rail_authority_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE operation jsonb;
BEGIN
 IF NEW.payment_rails IS NOT DISTINCT FROM OLD.payment_rails THEN RETURN NEW; END IF;
 BEGIN operation:=nullif(current_setting('ilwir.store_mutation',true),'')::jsonb;
 EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'product_rail_confirmation_required'; END;
 IF operation->>'action' IS DISTINCT FROM 'store.product_payment_rails_updated'
    OR operation->>'product_id' IS DISTINCT FROM NEW.id::text
    OR coalesce(operation->>'idempotency_key','') NOT LIKE 'product-rails:%' THEN
   RAISE EXCEPTION 'product_rail_confirmation_required' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_product_rail_authority_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_product_rail_authority_v1 BEFORE UPDATE OF payment_rails ON public.products
FOR EACH ROW EXECUTE FUNCTION public.guard_product_rail_authority_v1();
COMMIT;
