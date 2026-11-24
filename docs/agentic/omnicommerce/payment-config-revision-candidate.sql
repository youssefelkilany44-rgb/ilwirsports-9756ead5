-- Round 4 candidate: existing settings authority, no new settings table.
-- Reserve a migration version with Agent05 before moving into migrations.
BEGIN;
SET LOCAL lock_timeout='8s';
SET LOCAL statement_timeout='30s';

CREATE FUNCTION public.hitpay_config_revision_v1() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT pg_catalog.md5(pg_catalog.jsonb_build_object(
 'settings', (SELECT jsonb_build_array(s.xmin::text,s.mode,s.hitpay_enabled,s.whatsapp_enabled,s.duitnow_enabled,s.domain_rules) FROM public.hitpay_settings s WHERE id=1),
 'secrets', (SELECT coalesce(pg_catalog.jsonb_object_agg(m.slot,pg_catalog.jsonb_build_array(m.xmin::text,m.set_at)),'{}'::jsonb) FROM public.hitpay_secret_meta m)
 )::text)
$$;
REVOKE ALL ON FUNCTION public.hitpay_config_revision_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_config_revision_v1() TO service_role;

-- Audit receipt lives in existing admin_audit_log; unique only for this new action.
CREATE UNIQUE INDEX hitpay_config_confirm_v1_key_uq
 ON public.admin_audit_log ((metadata->>'operation_key'))
 WHERE action='hitpay.config_confirmed_v1';

CREATE FUNCTION public.hitpay_confirm_config_v1(
 p_actor uuid,p_revision text,p_operation_key text,p_change jsonb,p_live_check text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_revision text; next_revision text; previous jsonb; prior record; receipt uuid;
 kind text; target text; domain text; rail text; enabled boolean;
BEGIN
 IF p_actor IS NULL OR NOT public.has_role(p_actor,'admin'::public.app_role) THEN
  RAISE EXCEPTION 'PAYMENT_CONFIG_FORBIDDEN' USING ERRCODE='42501';
 END IF;
 IF p_revision IS NULL OR p_revision !~ '^[a-f0-9]{32}$' OR p_operation_key IS NULL
 OR p_operation_key !~ '^[a-f0-9]{64}$' OR jsonb_typeof(p_change) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID';
 END IF;
 kind:=p_change->>'kind'; target:=p_change->>'target';
 domain:=p_change->>'domain'; rail:=p_change->>'rail';
 IF kind='mode' THEN
  IF target IS NULL OR target NOT IN ('sandbox','live') OR p_change IS DISTINCT FROM jsonb_build_object('kind',kind,'target',target) THEN
   RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID';
  END IF;
 ELSIF kind IN ('rail','domain') THEN
  IF rail IS NULL OR rail NOT IN ('hitpay','whatsapp','duitnow') OR jsonb_typeof(p_change->'enabled') IS DISTINCT FROM 'boolean' THEN
   RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID';
  END IF;
  enabled:=(p_change->>'enabled')::boolean;
  IF kind='rail' AND p_change IS DISTINCT FROM jsonb_build_object('kind',kind,'rail',rail,'enabled',enabled) THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
  IF kind='domain' AND (domain IS NULL OR domain NOT IN ('store','memberships','boosts','flex_league','team_league')
   OR p_change IS DISTINCT FROM jsonb_build_object('kind',kind,'rail',rail,'domain',domain,'enabled',enabled)) THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
 ELSE RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
 -- Serialize configuration confirmations and fence ALL old settings/secret writes,
 -- including a credential rotation during the external read-only readiness probe.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ilwir.hitpay.config.v1',0));
 LOCK TABLE public.hitpay_secret_meta IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE public.hitpay_settings IN SHARE ROW EXCLUSIVE MODE;
 SELECT id,actor_id,metadata INTO prior FROM public.admin_audit_log WHERE action='hitpay.config_confirmed_v1'
  AND metadata->>'operation_key'=p_operation_key;
 IF FOUND THEN
  IF prior.actor_id IS DISTINCT FROM p_actor OR prior.metadata->>'before_revision' IS DISTINCT FROM p_revision
    OR prior.metadata->'change' IS DISTINCT FROM p_change THEN RAISE EXCEPTION 'PAYMENT_CONFIG_REPLAY_CONFLICT'; END IF;
  RETURN jsonb_build_object('receipt_id',prior.id,'revision',prior.metadata->>'after_revision','replayed',true);
 END IF;
 old_revision:=public.hitpay_config_revision_v1();
 IF old_revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'PAYMENT_CONFIG_STALE' USING ERRCODE='40001'; END IF;
 IF kind<>'mode' AND NOT EXISTS(SELECT 1 FROM public.hitpay_settings WHERE id=1) THEN RAISE EXCEPTION 'PAYMENT_CONFIG_MISSING'; END IF;
 IF kind IN ('rail','domain') AND rail='hitpay' AND enabled AND EXISTS(SELECT 1 FROM public.hitpay_settings WHERE id=1 AND mode='live') THEN RAISE EXCEPTION 'PAYMENT_CONFIG_USE_EXPLICIT_MODE_FLOW'; END IF;
 -- Capture a non-secret inverse command. Restoration must be re-previewed against
 -- the current revision and pass the same authorization and live gates.
 SELECT CASE kind WHEN 'mode' THEN jsonb_build_object('kind','mode','target',s.mode)
   WHEN 'rail' THEN jsonb_build_object('kind','rail','rail',rail,'enabled',CASE rail WHEN 'hitpay' THEN s.hitpay_enabled WHEN 'whatsapp' THEN s.whatsapp_enabled ELSE s.duitnow_enabled END)
   ELSE CASE WHEN jsonb_typeof(s.domain_rules->domain->rail)='boolean' THEN jsonb_build_object('kind','domain','domain',domain,'rail',rail,'enabled',s.domain_rules->domain->rail) ELSE NULL END END
 INTO previous FROM public.hitpay_settings s WHERE id=1;
 -- The existing functions remain the money-policy authority (including locked membership rails).
 IF kind='mode' THEN
  -- The service attests its read-only provider probe and explicit owner confirmation.
  -- The database independently requires local signed delivery evidence; a bare
  -- legacy 'ok' string or a sandbox delivery can never authorize activation.
  IF target='live' AND (
    p_live_check IS DISTINCT FROM 'GO LIVE REAL MONEY'
    OR NOT EXISTS(SELECT 1 FROM public.hitpay_settings s WHERE s.id=1 AND s.hitpay_enabled
      AND coalesce(s.domain_rules->'store'->>'hitpay','true')='true'
      AND coalesce(s.live_webhook_url,'https://ilwirsports.app/api/public/webhooks/hitpay')='https://ilwirsports.app/api/public/webhooks/hitpay')
    OR (SELECT count(*) FROM public.hitpay_secret_meta WHERE slot IN ('live_api_key','live_salt') AND set_at IS NOT NULL)<>2
    OR NOT EXISTS(SELECT 1 FROM public.webhook_events e JOIN public.orders o ON o.id::text=e.order_id::text
      WHERE e.provider='hitpay' AND e.event_type='ilwir_live_order_verified_v1'
      AND e.signature_valid IS TRUE AND e.http_status BETWEEN 200 AND 299
      AND coalesce(e.error,'')='' AND e.payment_id IS NOT NULL AND o.payment_mode='live'
      AND e.created_at>=now()-interval '30 days'
      AND e.created_at>=(SELECT max(set_at) FROM public.hitpay_secret_meta WHERE slot IN ('live_api_key','live_salt')))
  ) THEN
   RAISE EXCEPTION 'PAYMENT_CONFIG_LIVE_NOT_READY';
  END IF;
  PERFORM public.hitpay_admin_set_mode(target,p_actor,CASE WHEN target='live' THEN 'ok' ELSE NULL END);
 ELSIF kind='rail' THEN PERFORM public.admin_update_payment_rail(p_actor,rail,enabled);
 ELSE PERFORM public.admin_update_domain_rule(p_actor,domain,rail,enabled);
 END IF;
 next_revision:=public.hitpay_config_revision_v1();
 INSERT INTO public.admin_audit_log(actor_id,action,resource_type,resource_id,metadata)
 VALUES(p_actor,'hitpay.config_confirmed_v1','hitpay_settings','1',
 jsonb_build_object('operation_key',p_operation_key,'before_revision',old_revision,'after_revision',next_revision,'change',p_change,'previous_change',previous))
 RETURNING id INTO receipt;
 RETURN jsonb_build_object('receipt_id',receipt,'revision',next_revision,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text) TO service_role;
-- Existing mode writes must use the fenced wrapper after synchronized app rollout.
REVOKE EXECUTE ON FUNCTION public.hitpay_admin_set_mode(text,uuid,text) FROM service_role;
REVOKE EXECUTE ON FUNCTION public.admin_update_payment_rail(uuid,text,boolean) FROM service_role;
REVOKE EXECUTE ON FUNCTION public.admin_update_domain_rule(uuid,text,text,boolean) FROM service_role;
COMMIT;
