-- R136 review-only successor to R34: run inside the same transaction, before
-- the final COMMIT, after R34 has installed its receipt authority. Never
-- apply this fragment directly to production or enable a payment domain.
-- Sandbox and unknown HitPay modes are not real paid access. Manual grants
-- retain the existing non-Sandbox policy; explicitly Sandbox manual rows never qualify.
-- Do not derive entitlement from the ambient provider configuration.
-- Abort if this is not the exact R34 post-DDL preimage. CRLF normalization
-- accommodates source checkout line endings without weakening body identity.
DO $pre$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid AS oid, p.oid::regprocedure AS signature,md5(replace(p.prosrc,chr(13)||chr(10),chr(10))) AS digest
  FROM pg_proc p WHERE p.oid IN (
  to_regprocedure('public._internal_membership_tier(uuid)'),
  to_regprocedure('public.grant_monthly_membership_boosts()'),
  to_regprocedure('public.membership_paid_return_v2(uuid,uuid)'))
 LOOP
  IF f.digest IS DISTINCT FROM (CASE f.oid
   WHEN to_regprocedure('public._internal_membership_tier(uuid)') THEN 'f558645358cf20e352a291611e00bcc2'
   WHEN to_regprocedure('public.grant_monthly_membership_boosts()') THEN '111829fe17c7164afd033eeeb68581f9'
   WHEN to_regprocedure('public.membership_paid_return_v2(uuid,uuid)') THEN 'f202eef3bf03981aaef4d1af2ee8c0a6'
   ELSE NULL END)
  THEN RAISE EXCEPTION 'R136_PREIMAGE_DRIFT: %',f.signature; END IF;
 END LOOP;
 IF to_regprocedure('public._internal_membership_tier(uuid)') IS NULL
 OR to_regprocedure('public.grant_monthly_membership_boosts()') IS NULL
 OR to_regprocedure('public.membership_paid_return_v2(uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'R136_PREIMAGE_MISSING'; END IF;
END $pre$;


CREATE FUNCTION public._membership_real_payment_v1(m public.memberships)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT CASE
  WHEN m.provider='manual' THEN (m.payment_mode IS NULL OR m.payment_mode='live')
  WHEN m.provider='hitpay' AND m.payment_mode='live' THEN EXISTS(
    SELECT 1 FROM public.membership_billing_intents i
    JOIN public.membership_charge_receipts_v2 r ON r.intent_id=i.id AND r.phase='initial'
    JOIN public.membership_billing_events e ON e.provider='hitpay' AND e.event_id=r.event_id
    WHERE i.user_id=m.user_id AND i.tier=m.tier AND i.provider='hitpay'
      AND i.status='completed' AND i.payment_mode='live'
      AND i.recurring_billing_id=m.recurring_billing_id AND i.provider_ref=m.recurring_billing_id
      AND r.user_id=i.user_id AND r.tier=i.tier AND r.payment_mode='live'
      AND r.subscription_id=i.recurring_billing_id AND r.paid_at IS NOT NULL
      AND r.amount_cents=i.amount_cents AND r.currency=upper(i.currency)
      AND e.user_id=i.user_id AND e.tier=i.tier AND e.provider_ref=r.subscription_id
      AND e.event_type='succeeded' AND e.payload->>'authority'='membership_charge_v2'
      AND e.payload->>'charge_id'=r.charge_id::text AND e.payload->>'intent_id'=i.id::text
      AND e.payload->>'payment_mode'='live' AND e.payload->>'subscription_id'=r.subscription_id
      AND e.payload->>'phase'='initial' AND e.payload->>'amount_cents'=r.amount_cents::text
      AND e.payload->>'currency'=r.currency
  )
  ELSE false
 END
$fn$;
REVOKE ALL ON FUNCTION public._membership_real_payment_v1(public.memberships) FROM PUBLIC,anon,authenticated,service_role;
DO $acl$ DECLARE role_name text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='sandbox_exec') THEN
  REVOKE ALL ON FUNCTION public._membership_real_payment_v1(public.memberships) FROM sandbox_exec;
 END IF;
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec') LOOP
  IF has_function_privilege(role_name,'public._membership_real_payment_v1(public.memberships)','EXECUTE')
  THEN RAISE EXCEPTION 'R136_ENTITLEMENT_ACL_DRIFT: %',role_name; END IF;
 END LOOP;
 IF EXISTS (SELECT 1 FROM pg_proc p,LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  WHERE p.oid='public._membership_real_payment_v1(public.memberships)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee<>p.proowner)
 THEN RAISE EXCEPTION 'R136_ENTITLEMENT_NAMED_ACL_DRIFT'; END IF;
END $acl$;

CREATE OR REPLACE FUNCTION public._internal_membership_tier(_user_id uuid)
RETURNS public.membership_tier LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT m.tier FROM public.memberships m
 WHERE m.user_id=_user_id AND public._membership_real_payment_v1(m)
 AND ((m.status='active' AND (m.period_end IS NULL OR (isfinite(m.period_end) AND m.period_end>now())))
 OR (m.status='cancelled' AND m.period_end IS NOT NULL AND isfinite(m.period_end) AND m.period_end>now()))
 -- Paid HitPay always requires a finite entitlement boundary.
 AND (m.provider<>'hitpay' OR (m.period_end IS NOT NULL AND isfinite(m.period_end)))
 ORDER BY CASE m.tier WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 WHEN 'plus' THEN 2 ELSE 1 END DESC,
 m.period_end DESC NULLS LAST LIMIT 1
$fn$;

-- Use the same canonical resolver for monthly benefit eligibility.
-- Do not independently select a Sandbox or stale higher tier.
CREATE OR REPLACE FUNCTION public.grant_monthly_membership_boosts()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE v_count int:=0; v_user uuid; v_tier public.membership_tier;
BEGIN
 FOR v_user IN SELECT DISTINCT user_id FROM public.memberships WHERE tier IN ('pro','elite') ORDER BY user_id LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.membership_monthly_boost:'||v_user::text,0));
  v_tier:=public._internal_membership_tier(v_user);
  IF v_tier IS NULL OR v_tier NOT IN ('pro','elite') THEN CONTINUE; END IF;
  IF EXISTS(SELECT 1 FROM public.xp_boosts WHERE user_id=v_user AND source='membership'
   AND created_at>=date_trunc('month',now())) THEN CONTINUE; END IF;
  INSERT INTO public.xp_boosts(user_id,multiplier,expires_at,source)
  VALUES(v_user,2,now()+make_interval(hours=>CASE WHEN v_tier='elite' THEN 168 ELSE 24 END),'membership');
  v_count:=v_count+1;
 END LOOP;
 RETURN v_count;
END $fn$;
-- CREATE OR REPLACE preserves R34 ownership and ACLs. Keep them intact.
DO $post$ DECLARE role_name text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_proc WHERE oid IN ('public._membership_real_payment_v1(public.memberships)'::regprocedure,
  'public._internal_membership_tier(uuid)'::regprocedure,'public.grant_monthly_membership_boosts()'::regprocedure)
  AND pg_get_userbyid(proowner)<>current_user)
 THEN RAISE EXCEPTION 'R136_ENTITLEMENT_OWNER_DRIFT'; END IF;
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec') LOOP
  IF has_function_privilege(role_name,'public._internal_membership_tier(uuid)','EXECUTE')
   OR (role_name<>'service_role' AND has_function_privilege(role_name,'public.grant_monthly_membership_boosts()','EXECUTE'))
  THEN RAISE EXCEPTION 'R136_SELECTOR_ACL_DRIFT: %',role_name; END IF;
 END LOOP;
END $post$;


CREATE OR REPLACE FUNCTION public.membership_paid_return_v2(p_user_id uuid,p_intent_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT coalesce((SELECT jsonb_build_object('ok',true,'tier',i.tier,'payment_mode',i.payment_mode)
 FROM public.membership_billing_intents i
 JOIN public.membership_charge_receipts_v2 r ON r.intent_id=i.id AND r.phase='initial'
 JOIN public.membership_billing_events e ON e.provider='hitpay' AND e.event_id=r.event_id
 JOIN public.memberships m ON m.user_id=i.user_id AND m.tier=i.tier
 WHERE auth.role()='service_role' AND i.id=p_intent_id AND i.user_id=p_user_id AND i.provider='hitpay' AND i.status='completed'
 AND r.user_id=i.user_id AND r.tier=i.tier AND r.payment_mode=i.payment_mode AND r.subscription_id=i.recurring_billing_id
 AND r.amount_cents=i.amount_cents AND r.currency=upper(i.currency) AND r.paid_at IS NOT NULL
 AND e.user_id=i.user_id AND e.tier=i.tier AND e.provider_ref=r.subscription_id
 AND e.event_type='succeeded' AND e.payload->>'authority'='membership_charge_v2'
 AND e.payload->>'charge_id'=r.charge_id::text AND e.payload->>'intent_id'=i.id::text
 AND e.payload->>'payment_mode'=i.payment_mode AND e.payload->>'subscription_id'=r.subscription_id
 AND e.payload->>'phase'='initial' AND e.payload->>'amount_cents'=r.amount_cents::text
 AND e.payload->>'currency'=r.currency AND i.provider_ref=r.subscription_id
 AND m.provider='hitpay' AND m.recurring_billing_id=r.subscription_id AND m.payment_mode=r.payment_mode
 AND m.status IN ('active','cancelled') AND isfinite(m.period_end) AND m.period_end>now() AND (i.payment_mode='sandbox' OR (i.payment_mode='live' AND public._membership_real_payment_v1(m)))),
 jsonb_build_object('ok',false,'tier',null,'reason','payment_confirmation_pending'));
$fn$;

DO $return_acl$ DECLARE role_name text; BEGIN
 IF (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.membership_paid_return_v2(uuid,uuid)'::regprocedure)<>current_user
 THEN RAISE EXCEPTION 'R136_RETURN_OWNER_DRIFT'; END IF;
 IF NOT has_function_privilege('service_role','public.membership_paid_return_v2(uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'R136_RETURN_SERVICE_ACL_DRIFT'; END IF;
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec') LOOP
  IF has_function_privilege(role_name,'public.membership_paid_return_v2(uuid,uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'R136_RETURN_ACL_DRIFT: %',role_name; END IF;
 END LOOP;
END $return_acl$;
