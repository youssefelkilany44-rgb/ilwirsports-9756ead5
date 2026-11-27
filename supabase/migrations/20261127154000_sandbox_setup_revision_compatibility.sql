-- R87 forward compatibility: keep one-time Sandbox onboarding available through the numbered revision prerequisite.
-- No R45 cutover, payment activation, credential overwrite, or mode/rail change.
-- Preserve existing v2-authority exclusion, role checks and empty Vault checks.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';

CREATE OR REPLACE FUNCTION public.admin_initial_sandbox_setup_status_v1(p_actor uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_actor IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.user_roles r WHERE r.user_id=p_actor AND r.role::text IN ('admin','super_admin')
 ) THEN RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN EXISTS(SELECT 1 FROM public.hitpay_settings WHERE id=1 AND mode='sandbox')
  AND pg_catalog.to_regprocedure('public.admin_payment_readiness_v2()') IS NULL
  AND NOT EXISTS(SELECT 1 FROM public.hitpay_secret_meta WHERE slot IN ('sandbox_api_key','sandbox_salt','sandbox_standby_salt'))
  AND NOT EXISTS(SELECT 1 FROM vault.secrets WHERE name IN ('hitpay_sandbox_api_key','hitpay_sandbox_salt','hitpay_sandbox_standby_salt'));
END $$;

CREATE OR REPLACE FUNCTION public.admin_initial_sandbox_setup_v1(p_actor uuid,p_api_key text,p_salt text,p_standby_salt text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE v_slot text; v_value text; v_slots text[]:=ARRAY['sandbox_api_key','sandbox_salt'];
BEGIN
 IF p_actor IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.user_roles r WHERE r.user_id=p_actor AND r.role::text IN ('admin','super_admin')
 ) THEN RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE='42501'; END IF;
 -- Same ordering as the revision-bound configuration confirmation: advisory
 -- lock, metadata relation, then settings row. Never wait indefinitely.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('ilwir.hitpay.config.v1',0))
 THEN RAISE EXCEPTION 'SANDBOX_INITIAL_SETUP_BUSY' USING ERRCODE='55P03'; END IF;
 LOCK TABLE public.hitpay_secret_meta IN SHARE ROW EXCLUSIVE MODE;
 -- Serialize against configuration updates. No existing secret is updated.
 PERFORM 1 FROM public.hitpay_settings WHERE id=1 AND mode='sandbox' FOR UPDATE;
 IF NOT FOUND OR public.admin_initial_sandbox_setup_status_v1(p_actor) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'SANDBOX_INITIAL_SETUP_UNAVAILABLE' USING ERRCODE='42501'; END IF;
 IF p_api_key IS NULL OR p_salt IS NULL OR p_api_key=p_salt
 THEN RAISE EXCEPTION 'SANDBOX_INITIAL_SETUP_INVALID' USING ERRCODE='22023'; END IF;
 IF p_standby_salt IS NOT NULL THEN
  IF p_standby_salt=p_api_key OR p_standby_salt=p_salt THEN RAISE EXCEPTION 'SANDBOX_INITIAL_SETUP_INVALID' USING ERRCODE='22023'; END IF;
  v_slots:=array_append(v_slots,'sandbox_standby_salt');
 END IF;
 FOREACH v_slot IN ARRAY v_slots LOOP
  v_value:=CASE v_slot WHEN 'sandbox_api_key' THEN p_api_key WHEN 'sandbox_salt' THEN p_salt ELSE p_standby_salt END;
  IF char_length(v_value) NOT BETWEEN 8 AND 512 OR v_value ~ '[[:space:]]'
  THEN RAISE EXCEPTION 'SANDBOX_INITIAL_SETUP_INVALID' USING ERRCODE='22023'; END IF;
 END LOOP;
 BEGIN
  FOREACH v_slot IN ARRAY v_slots LOOP
   v_value:=CASE v_slot WHEN 'sandbox_api_key' THEN p_api_key WHEN 'sandbox_salt' THEN p_salt ELSE p_standby_salt END;
   -- Vault names and metadata slot constraints reject concurrent inserts.
   -- The whole operation, including audit, rolls back if any slot conflicts.
   PERFORM vault.create_secret(v_value,'hitpay_'||v_slot,'HitPay initial Sandbox setup');
   INSERT INTO public.hitpay_secret_meta(slot,last4,set_at,set_by) VALUES(v_slot,right(v_value,4),now(),p_actor);
  END LOOP;
  INSERT INTO public.admin_audit_log(actor_id,action,resource_type,resource_id,metadata)
    VALUES(p_actor,'payment.sandbox_initial_setup','hitpay_settings','1',jsonb_build_object('slots',v_slots,'mode','sandbox','activation',false));
 EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'SANDBOX_INITIAL_SETUP_SAVE_REFUSED';
 END;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.admin_initial_sandbox_setup_status_v1(uuid),public.admin_initial_sandbox_setup_v1(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_initial_sandbox_setup_status_v1(uuid),public.admin_initial_sandbox_setup_v1(uuid,text,text,text) TO service_role;
DO $acl$ DECLARE r text; f regprocedure; BEGIN
 FOREACH f IN ARRAY ARRAY['public.admin_initial_sandbox_setup_status_v1(uuid)'::regprocedure,'public.admin_initial_sandbox_setup_v1(uuid,text,text,text)'::regprocedure] LOOP
  FOR r IN SELECT rolname FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec','authenticator') LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I',f,r);
   IF has_function_privilege(r,f,'EXECUTE') THEN RAISE EXCEPTION 'SANDBOX_SETUP_ACL_DRIFT'; END IF;
  END LOOP;
  IF NOT has_function_privilege('service_role',f,'EXECUTE') THEN RAISE EXCEPTION 'SANDBOX_SETUP_SERVICE_ACL'; END IF;
 END LOOP;
END $acl$;
NOTIFY pgrst,'reload schema';
COMMIT;
