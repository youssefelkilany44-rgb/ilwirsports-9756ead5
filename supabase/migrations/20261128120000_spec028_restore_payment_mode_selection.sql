-- Spec 028 A2 / R100: restore revision-bound environment selection.
-- Preserve the control/runtime separation: no customer-payment activation,
-- no secret writes, no provider calls, no active mode change in this migration.
-- New Live selection still requires a successful read-only provider key probe
-- in the admin server and the existing Vault/role/revision/idempotency checks.
DO $preimage$
BEGIN
 IF current_user <> 'postgres' THEN RAISE EXCEPTION 'PAYMENT_MODE_MIGRATION_OWNER'; END IF;
 IF EXISTS (
   SELECT 1 FROM (VALUES
     ('public.hitpay_admin_set_mode(text,uuid,text)','5ecb3dce2a3ba02ada0bda3e4782f9df',false),
     ('public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text)','c86cca6146bdd9645990605fe4e7ad12',true),
     ('public.admin_payment_configuration_authority_v2()','027dd4feb4a634ad93d814176e1e9fb7',true)
   ) AS expected(signature,body_md5,service_exec)
   LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure(expected.signature)
   WHERE p.oid IS NULL OR md5(p.prosrc) IS DISTINCT FROM expected.body_md5
     OR pg_catalog.pg_get_userbyid(p.proowner) IS DISTINCT FROM 'postgres'
     OR p.prosecdef IS DISTINCT FROM true
     OR pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE') IS DISTINCT FROM expected.service_exec
     OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE') IS DISTINCT FROM false
     OR pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') IS DISTINCT FROM false
 ) THEN RAISE EXCEPTION 'PAYMENT_MODE_MIGRATION_PREIMAGE_CHANGED'; END IF;
END $preimage$;

CREATE OR REPLACE FUNCTION public.hitpay_admin_set_mode(p_mode text, p_actor uuid, p_live_check text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_previous text;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF p_mode IS NULL OR p_mode NOT IN ('sandbox', 'live') THEN
    RAISE EXCEPTION 'HITPAY_MODE_INVALID' USING ERRCODE = '22023';
  END IF;
  IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'HITPAY_ACTOR_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF p_mode = 'live' THEN
    IF p_live_check IS DISTINCT FROM 'ok' THEN
      RAISE EXCEPTION 'HITPAY_LIVE_CHECK_REQUIRED' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_api_key')
      OR NOT EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_salt')
      OR NOT EXISTS (SELECT 1 FROM vault.secrets s WHERE s.name = 'hitpay_live_api_key')
      OR NOT EXISTS (SELECT 1 FROM vault.secrets s WHERE s.name = 'hitpay_live_salt') THEN
      RAISE EXCEPTION 'HITPAY_LIVE_KEYS_MISSING' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT s.mode INTO v_previous FROM public.hitpay_settings s WHERE s.id = 1;

  INSERT INTO public.hitpay_settings (id, mode, updated_at, updated_by)
  VALUES (1, p_mode, now(), p_actor)
  ON CONFLICT (id) DO UPDATE SET mode = EXCLUDED.mode, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor,
    'hitpay.mode_changed',
    'hitpay_settings',
    '1',
    jsonb_build_object(
      'from', coalesce(v_previous, 'unset'),
      'to', p_mode,
      'live_check', CASE WHEN p_mode = 'live' THEN 'ok' ELSE 'not_required' END
    )
  );

  RETURN jsonb_build_object('mode', p_mode, 'previous', coalesce(v_previous, 'unset'));
END;
$$;

CREATE OR REPLACE FUNCTION public.hitpay_confirm_config_v1(p_actor uuid,p_revision text,p_operation_key text,p_change jsonb,p_live_check text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE prior public.payment_authority_receipts_v2%ROWTYPE; s public.hitpay_settings%ROWTYPE; kind text; rail text; domain text; target text; enabled boolean;
 req jsonb; previous jsonb; nextrev text; aid uuid; result jsonb;
BEGIN
 IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'PAYMENT_CONFIG_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_revision IS NULL OR p_revision !~ '^[a-f0-9]{32}$' OR p_operation_key IS NULL OR p_operation_key !~ '^[a-f0-9]{64}$' OR jsonb_typeof(p_change) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
 kind:=p_change->>'kind'; rail:=p_change->>'rail'; domain:=p_change->>'domain'; target:=p_change->>'target';
 IF kind='mode' THEN
  IF target IS NULL OR target NOT IN ('sandbox','live') OR p_change IS DISTINCT FROM jsonb_build_object('kind',kind,'target',target) THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
 ELSIF kind IN ('rail','domain') THEN
  IF rail IS NULL OR rail NOT IN ('hitpay','whatsapp','duitnow') OR jsonb_typeof(p_change->'enabled') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
  enabled:=(p_change->>'enabled')::boolean;
  IF kind='rail' AND p_change IS DISTINCT FROM jsonb_build_object('kind',kind,'rail',rail,'enabled',enabled) THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
  IF kind='domain' AND (domain IS NULL OR domain NOT IN ('store','memberships','boosts','flex_league','team_league') OR p_change IS DISTINCT FROM jsonb_build_object('kind',kind,'rail',rail,'domain',domain,'enabled',enabled)) THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
 ELSE RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
 PERFORM public._payment_authority_lock_v2();
 req:=jsonb_build_object('revision',p_revision,'change',p_change);
 SELECT * INTO prior FROM public.payment_authority_receipts_v2 WHERE scope='config' AND operation_key=p_operation_key;
 IF FOUND THEN
  IF prior.actor IS DISTINCT FROM p_actor OR prior.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'PAYMENT_CONFIG_REPLAY_CONFLICT'; END IF;
  RETURN prior.result||'{"replayed":true}'::jsonb;
 END IF;
 IF EXISTS(SELECT 1 FROM public.admin_audit_log WHERE action='hitpay.config_confirmed_v1' AND metadata->>'operation_key'=p_operation_key) THEN RAISE EXCEPTION 'PAYMENT_LEGACY_RECEIPT_RECONCILIATION_REQUIRED'; END IF;
 SELECT * INTO s FROM public.hitpay_settings WHERE id=1 FOR UPDATE NOWAIT;
 IF NOT FOUND OR s.mode IS NULL OR s.mode NOT IN ('sandbox','live') THEN RAISE EXCEPTION 'PAYMENT_CONFIG_MISSING'; END IF;
 IF public.hitpay_config_revision_v1() IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'PAYMENT_CONFIG_STALE' USING ERRCODE='40001'; END IF;
 previous:=CASE kind WHEN 'mode' THEN jsonb_build_object('kind',kind,'target',s.mode)
 WHEN 'rail' THEN jsonb_build_object('kind',kind,'rail',rail,'enabled',CASE rail WHEN 'hitpay' THEN s.hitpay_enabled WHEN 'whatsapp' THEN s.whatsapp_enabled ELSE s.duitnow_enabled END)
 ELSE CASE WHEN jsonb_typeof(s.domain_rules->domain->rail)='boolean' THEN jsonb_build_object('kind',kind,'domain',domain,'rail',rail,'enabled',s.domain_rules->domain->rail) ELSE NULL END END;
 INSERT INTO public.payment_authority_context_v2 VALUES(txid_current(),'config',p_actor,NULL,p_operation_key,req);
 IF kind='mode' THEN PERFORM public.hitpay_admin_set_mode(target,p_actor,p_live_check);
 ELSIF kind='rail' THEN PERFORM public.admin_update_payment_rail(p_actor,rail,enabled);
 ELSE PERFORM public.admin_update_domain_rule(p_actor,domain,rail,enabled); END IF;
 nextrev:=public.hitpay_config_revision_v1();
 INSERT INTO public.admin_audit_log(actor_id,action,resource_type,resource_id,metadata)
 VALUES(p_actor,'hitpay.config_confirmed_v1','hitpay_settings','1',jsonb_build_object('operation_key',p_operation_key,'before_revision',p_revision,'after_revision',nextrev,'change',p_change,'previous_change',previous)) RETURNING id INTO aid;
 result:=jsonb_build_object('receipt_id',aid,'revision',nextrev,'replayed',false);
 INSERT INTO public.payment_authority_receipts_v2 VALUES('config',p_operation_key,p_actor,NULL,req,result);
 DELETE FROM public.payment_authority_context_v2 WHERE xid=txid_current();
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.admin_payment_configuration_authority_v2() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.hitpay_settings%ROWTYPE; manual public.hitpay_settings%ROWTYPE; rev text; hp boolean; wa boolean; dn boolean; evidence jsonb:=null; rules jsonb:='{}'::jsonb; d text; r jsonb; enabled jsonb; configured jsonb;
BEGIN
 SELECT * INTO s FROM public.hitpay_settings WHERE id=1;
 IF NOT FOUND OR s.mode IS NULL OR s.mode NOT IN ('sandbox','live') OR s.hitpay_enabled IS NULL OR s.whatsapp_enabled IS NULL OR s.duitnow_enabled IS NULL THEN RETURN NULL; END IF;
 rev:=public.hitpay_config_revision_v1();
 hp:=public._payment_vault_ready_v2(s.mode);
 IF hp THEN evidence:=jsonb_build_object('source','vault','mode',s.mode,'revision',rev); END IF;
 manual:=s; manual.whatsapp_enabled:=true; manual.duitnow_enabled:=true;
 wa:=public._payment_whatsapp_ready_v2(manual); dn:=public._payment_duitnow_ready_v2(manual);
 FOR d IN SELECT unnest(ARRAY['store','memberships','boosts','flex_league','team_league']) LOOP
  r:=CASE WHEN d IN ('memberships','boosts') THEN '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb WHEN public._payment_rail_shape_v2(s.domain_rules->d) THEN s.domain_rules->d ELSE '{"hitpay":false,"whatsapp":false,"duitnow":false}'::jsonb END;
  rules:=rules||jsonb_build_object(d,r);
 END LOOP;
 enabled:=jsonb_build_object('hitpay',s.hitpay_enabled,'whatsapp',s.whatsapp_enabled,'duitnow',s.duitnow_enabled);
 configured:=jsonb_build_object('hitpay',hp,'whatsapp',wa,'duitnow',dn);
 RETURN jsonb_build_object('control_plane_version','vault-control-v1','accepting_new_payments',false,'authority_version','payment-authority-v2','revision',rev,'mode',s.mode,'enabled',enabled,'configured',configured,'ready',jsonb_build_object('hitpay',s.hitpay_enabled AND hp,'whatsapp',s.whatsapp_enabled AND wa,'duitnow',s.duitnow_enabled AND dn),'domain_rules',rules,'hitpay_evidence',evidence);
END $$;
-- Reassert the reviewed ACL without broadening it.
REVOKE ALL ON FUNCTION public.hitpay_admin_set_mode(text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text) TO service_role;
REVOKE ALL ON FUNCTION public.admin_payment_configuration_authority_v2() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_payment_configuration_authority_v2() TO service_role;
-- CREATE OR REPLACE preserves existing owners; verify no privilege widening.
DO $acl$
BEGIN
 IF has_function_privilege('service_role','public.hitpay_admin_set_mode(text,uuid,text)','EXECUTE')
   OR has_function_privilege('authenticated','public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text)','EXECUTE')
   OR has_function_privilege('anon','public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text)','EXECUTE')
   OR has_function_privilege('authenticated','public.admin_payment_configuration_authority_v2()','EXECUTE')
   OR has_function_privilege('anon','public.admin_payment_configuration_authority_v2()','EXECUTE')
 THEN RAISE EXCEPTION 'PAYMENT_MODE_MIGRATION_ACL'; END IF;
 IF public.admin_payment_readiness_v2()->'accepting_new_payments' IS DISTINCT FROM 'false'::jsonb
 THEN RAISE EXCEPTION 'PAYMENT_RUNTIME_HOLD_CHANGED'; END IF;
END $acl$;
