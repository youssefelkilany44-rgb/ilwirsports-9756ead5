-- R137: all-domain payment parity (store, memberships, boosts, flex_league, team_league)
-- Ensures Sandbox and Live compute accepting_domains identically from verified control-plane
-- readiness and domain_rules, while keeping memberships fail-closed unless R136 V2 RPCs exist.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE OR REPLACE FUNCTION public.admin_payment_readiness_v2()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  control jsonb;
  configured boolean;
  ready boolean;
  accepting boolean;
  hp_ready boolean;
  wa_ready boolean;
  dn_ready boolean;
  membership_v2_ready boolean;
  domains jsonb := '[]'::jsonb;
BEGIN
  control := public.admin_payment_configuration_authority_v2();
  IF control IS NULL THEN RETURN NULL; END IF;

  IF EXISTS(SELECT 1 FROM public.store_manual_mode_parity_v1 WHERE id = 1 AND enabled) THEN
    hp_ready := COALESCE(control->'configured'->>'hitpay' = 'true', false)
      AND COALESCE(control->'enabled'->>'hitpay' = 'true', false);
    wa_ready := COALESCE(control->'configured'->>'whatsapp' = 'true', false)
      AND COALESCE(control->'enabled'->>'whatsapp' = 'true', false);
    dn_ready := COALESCE(control->'configured'->>'duitnow' = 'true', false)
      AND COALESCE(control->'enabled'->>'duitnow' = 'true', false);

    -- Store supports HitPay, WhatsApp, and DuitNow per domain_rules.store.
    IF COALESCE(
      (hp_ready AND control->'domain_rules'->'store'->>'hitpay' = 'true')
      OR (wa_ready AND control->'domain_rules'->'store'->>'whatsapp' = 'true')
      OR (dn_ready AND control->'domain_rules'->'store'->>'duitnow' = 'true'),
      false
    ) THEN
      domains := domains || '["store"]'::jsonb;
    END IF;

    -- Memberships are HitPay-only and require R136 V2 billing/isolation RPCs.
    membership_v2_ready :=
      to_regprocedure('public.claim_membership_checkout_slot_v2(uuid,public.membership_tier,text,integer,text,text)') IS NOT NULL
      AND to_regprocedure('public.apply_membership_charge_v2(text,text,uuid,text,integer,text,timestamptz,text)') IS NOT NULL
      AND to_regprocedure('public.membership_paid_return_v2(uuid,uuid)') IS NOT NULL;
    IF membership_v2_ready AND COALESCE(hp_ready AND control->'domain_rules'->'memberships'->>'hitpay' = 'true', false) THEN
      domains := domains || '["memberships"]'::jsonb;
    END IF;

    -- Boosts are HitPay-only.
    IF COALESCE(hp_ready AND control->'domain_rules'->'boosts'->>'hitpay' = 'true', false) THEN
      domains := domains || '["boosts"]'::jsonb;
    END IF;

    -- Flex League and Team League support HitPay, WhatsApp, and DuitNow per domain_rules.
    IF COALESCE(
      (hp_ready AND control->'domain_rules'->'flex_league'->>'hitpay' = 'true')
      OR (wa_ready AND control->'domain_rules'->'flex_league'->>'whatsapp' = 'true')
      OR (dn_ready AND control->'domain_rules'->'flex_league'->>'duitnow' = 'true'),
      false
    ) THEN
      domains := domains || '["flex_league"]'::jsonb;
    END IF;

    IF COALESCE(
      (hp_ready AND control->'domain_rules'->'team_league'->>'hitpay' = 'true')
      OR (wa_ready AND control->'domain_rules'->'team_league'->>'whatsapp' = 'true')
      OR (dn_ready AND control->'domain_rules'->'team_league'->>'duitnow' = 'true'),
      false
    ) THEN
      domains := domains || '["team_league"]'::jsonb;
    END IF;

    accepting := jsonb_array_length(domains) > 0;
    RETURN (control - 'control_plane_version') || jsonb_build_object(
      'accepting_new_payments', accepting,
      'accepting_domains', domains
    );
  END IF;

  -- Legacy R102 fallback when store_manual_mode_parity_v1 is disabled.
  configured := COALESCE(
    control->>'mode' = 'sandbox'
    AND control->'configured'->>'hitpay' = 'true'
    AND EXISTS(SELECT 1 FROM public.store_sandbox_release_v1 WHERE id = 1 AND enabled),
    false
  );
  ready := configured AND COALESCE(control->'enabled'->>'hitpay' = 'true', false);
  accepting := ready AND COALESCE(control->'domain_rules'->'store'->>'hitpay' = 'true', false);
  RETURN (control - 'control_plane_version') || jsonb_build_object(
    'configured', jsonb_build_object('hitpay', configured, 'whatsapp', false, 'duitnow', false),
    'ready', jsonb_build_object('hitpay', ready, 'whatsapp', false, 'duitnow', false),
    'accepting_new_payments', accepting,
    'accepting_domains', CASE WHEN accepting THEN '["store"]'::jsonb ELSE '[]'::jsonb END,
    'hitpay_evidence', CASE WHEN configured THEN control->'hitpay_evidence' ELSE NULL END
  );
END
$function$;

REVOKE ALL ON FUNCTION public.admin_payment_readiness_v2() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_payment_readiness_v2() TO service_role;

COMMIT;
