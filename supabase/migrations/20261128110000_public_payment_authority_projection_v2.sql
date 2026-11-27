-- R97 / Spec 028 FR-028-111: public, nonsecret payment-method projection.
-- Follow-up to R92's deliberately preserved legacy public RPC. This only fixes
-- anonymous read compatibility; the independent runtime authority remains the
-- sole checkout permission. Do NOT enable customer payments or Live mode here.
-- No secrets, personal actor data, raw account digits or provider proof exposed.
CREATE OR REPLACE FUNCTION public.get_public_payment_methods()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  authority jsonb;
  projection public.public_payment_methods%ROWTYPE;
  accepting boolean;
  hitpay_ok boolean;
  whatsapp_ok boolean;
  duitnow_ok boolean;
BEGIN
  -- The projection is a same-transaction change hint, not payment authority.
  SELECT * INTO projection FROM public.public_payment_methods WHERE id = 1;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- SECURITY DEFINER permits only this public safe wrapper to consume the
  -- service-role-only runtime function. Its direct ACL must remain unchanged.
  authority := public.admin_payment_readiness_v2();
  IF authority IS NULL
     OR authority->>'authority_version' IS DISTINCT FROM 'payment-authority-v2'
     OR coalesce(authority->>'revision', '') !~ '^[a-f0-9]{32}$'
     OR jsonb_typeof(authority->'accepting_new_payments') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'enabled') IS DISTINCT FROM 'object'
     OR jsonb_typeof(authority->'ready') IS DISTINCT FROM 'object'
     OR jsonb_typeof(authority->'domain_rules') IS DISTINCT FROM 'object'
     OR jsonb_typeof(authority->'enabled'->'hitpay') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'enabled'->'whatsapp') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'enabled'->'duitnow') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'ready'->'hitpay') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'ready'->'whatsapp') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(authority->'ready'->'duitnow') IS DISTINCT FROM 'boolean'
  THEN RETURN NULL; END IF;

  -- Refuse a mixed snapshot after an incomplete publication update. We must
  -- never combine settings from one revision with readiness from another.
  IF projection.hitpay_enabled IS DISTINCT FROM (authority->'enabled'->>'hitpay')::boolean
     OR projection.whatsapp_enabled IS DISTINCT FROM (authority->'enabled'->>'whatsapp')::boolean
     OR projection.duitnow_enabled IS DISTINCT FROM (authority->'enabled'->>'duitnow')::boolean
     OR projection.domain_rules IS DISTINCT FROM authority->'domain_rules'
  THEN RETURN NULL; END IF;

  accepting := (authority->>'accepting_new_payments')::boolean;
  hitpay_ok := accepting AND (authority->'ready'->>'hitpay')::boolean;
  whatsapp_ok := accepting AND (authority->'ready'->>'whatsapp')::boolean;
  duitnow_ok := accepting AND (authority->'ready'->>'duitnow')::boolean;

  -- While the R92 incident safety hold is active, never expose a method as
  -- ready even if the legacy projection still shows configured flags as true.
  -- If a future reviewed release authorizes acceptance, detect out-of-sync
  -- legacy readiness before returning any ready method.
  IF accepting AND (
       projection.hitpay_ready IS DISTINCT FROM hitpay_ok
       OR projection.whatsapp_ready IS DISTINCT FROM whatsapp_ok
       OR projection.duitnow_ready IS DISTINCT FROM duitnow_ok
     ) THEN RETURN NULL; END IF;

  RETURN jsonb_build_object(
    'authority_version', 'payment-authority-v2',
    'accepting_new_payments', accepting,
    'hitpay_enabled', (authority->'enabled'->>'hitpay')::boolean,
    'whatsapp_enabled', (authority->'enabled'->>'whatsapp')::boolean,
    'duitnow_enabled', (authority->'enabled'->>'duitnow')::boolean,
    'hitpay_ready', hitpay_ok,
    'whatsapp_ready', whatsapp_ok,
    'duitnow_ready', duitnow_ok,
    'hitpay_ready_until', CASE WHEN hitpay_ok AND authority->'hitpay_evidence'->>'source' = 'env'
      THEN authority->'hitpay_evidence'->>'expires_at' ELSE NULL END,
    'whatsapp_number', CASE WHEN whatsapp_ok THEN projection.whatsapp_number ELSE NULL END,
    'duitnow_qr_image_url', CASE WHEN duitnow_ok THEN projection.duitnow_qr_image_url ELSE NULL END,
    'duitnow_account_name', CASE WHEN duitnow_ok THEN projection.duitnow_account_name ELSE NULL END,
    -- The customer never receives bank account digits, even after acceptance.
    'duitnow_account_number', CASE WHEN duitnow_ok
      AND nullif(btrim(coalesce(projection.duitnow_account_number,'')), '') IS NOT NULL
      THEN '****' ELSE NULL END,
    'domain_rules', authority->'domain_rules',
    'updated_at', projection.updated_at
  );
END
$function$;

REVOKE ALL ON FUNCTION public.get_public_payment_methods() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_payment_methods() TO anon, authenticated, service_role;
