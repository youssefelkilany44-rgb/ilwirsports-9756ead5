-- 20261101093000 · Spec 028 M4 (T101 + T112 Amendment A2):
-- Per-product payment rails, narrowed HitPay-only lock (memberships + boosts ONLY;
-- flex_league + team_league open across all 3 rails), Store DuitNow QR verification
-- & history, and supabase_realtime publication membership for instant sync (FR-028-111).
--
-- Forward-only, idempotent, lock_timeout = 8s. No DROP TABLE, no TRUNCATE.

SET lock_timeout = '8s';

-- 1. Per-product rails (store products).
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS payment_rails jsonb NOT NULL
    DEFAULT '{"hitpay":true,"whatsapp":true,"duitnow":true}'::jsonb;

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_payment_rails_shape_check;
ALTER TABLE public.products ADD CONSTRAINT products_payment_rails_shape_check CHECK (
  jsonb_typeof(payment_rails) = 'object'
  AND payment_rails ?& ARRAY['hitpay', 'whatsapp', 'duitnow']
  AND jsonb_typeof(payment_rails->'hitpay') = 'boolean'
  AND jsonb_typeof(payment_rails->'whatsapp') = 'boolean'
  AND jsonb_typeof(payment_rails->'duitnow') = 'boolean'
);

-- Boost XP (product_kind = 'power_up') is permanently locked to HitPay only.
UPDATE public.products
   SET payment_rails = '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb
 WHERE product_kind = 'power_up'
   AND payment_rails IS DISTINCT FROM '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb;

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_power_up_hitpay_only_check;
ALTER TABLE public.products ADD CONSTRAINT products_power_up_hitpay_only_check CHECK (
  product_kind <> 'power_up'
  OR payment_rails = '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb
);

-- 2. Domain rules (Amendment A2 narrowed lock: memberships + boosts locked HitPay-only;
--    flex_league + team_league open with standalone toggles).
UPDATE public.hitpay_settings
   SET domain_rules = coalesce(domain_rules, '{}'::jsonb) || jsonb_build_object(
         'memberships', '{"hitpay":true,"duitnow":false,"whatsapp":false}'::jsonb,
         'boosts',      '{"hitpay":true,"duitnow":false,"whatsapp":false}'::jsonb,
         'flex_league', coalesce(domain_rules->'flex_league', '{"hitpay":true,"duitnow":true,"whatsapp":true}'::jsonb),
         'team_league', coalesce(domain_rules->'team_league', '{"hitpay":true,"duitnow":true,"whatsapp":true}'::jsonb)
       ),
       updated_at = now()
 WHERE id = 1;

-- 3. admin_update_domain_rule: enforce narrowed HitPay-only lock on memberships + boosts (FR-028-109).
DROP FUNCTION IF EXISTS public.admin_update_domain_rule(uuid, text, text, boolean);
CREATE OR REPLACE FUNCTION public.admin_update_domain_rule(
  p_actor uuid,
  p_domain text,
  p_rail text,
  p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_settings_id integer;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_domain IS NULL OR p_domain NOT IN ('store', 'memberships', 'boosts', 'flex_league', 'team_league') THEN
    RAISE EXCEPTION 'PAYMENT_DOMAIN_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_rail IS NULL OR p_rail NOT IN ('hitpay', 'whatsapp', 'duitnow') THEN
    RAISE EXCEPTION 'PAYMENT_RAIL_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_enabled IS NULL THEN
    RAISE EXCEPTION 'PAYMENT_DOMAIN_RULE_ENABLED_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_domain IN ('memberships', 'boosts') AND p_rail <> 'hitpay' AND p_enabled THEN
    RAISE EXCEPTION 'rail_not_allowed_for_domain'
      USING ERRCODE = 'P0001', HINT = 'HitPay only (owner rule A2)';
  END IF;
  IF p_domain IN ('memberships', 'boosts') AND p_rail = 'hitpay' AND NOT p_enabled THEN
    RAISE EXCEPTION 'rail_not_allowed_for_domain'
      USING ERRCODE = 'P0001', HINT = 'HitPay cannot be disabled on HitPay-only domains (owner rule A2)';
  END IF;

  UPDATE public.hitpay_settings
  SET domain_rules = jsonb_set(
        coalesce(domain_rules, '{}'::jsonb),
        ARRAY[p_domain],
        coalesce(domain_rules->p_domain, '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb)
          || jsonb_build_object(p_rail, p_enabled),
        true
      ),
      updated_at = now(),
      updated_by = p_actor
  WHERE id = 1
  RETURNING id INTO v_settings_id;

  IF v_settings_id IS NULL THEN
    RAISE EXCEPTION 'PAYMENT_SETTINGS_MISSING' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor,
    'payment.domain_rule_updated',
    'hitpay_settings',
    p_domain || ':' || p_rail,
    jsonb_build_object('domain', p_domain, 'rail', p_rail, 'enabled', p_enabled)
  );

  RETURN jsonb_build_object('domain', p_domain, 'rail', p_rail, 'enabled', p_enabled);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_domain_rule(uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_domain_rule(uuid, text, text, boolean) TO service_role;

-- 4. Store DuitNow QR verification columns + history table (A1 §4d).
ALTER TABLE public.hitpay_settings
  ADD COLUMN IF NOT EXISTS duitnow_qr_verified_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS duitnow_qr_merchant_name text NULL;

CREATE TABLE IF NOT EXISTS public.store_duitnow_qr_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_path text NOT NULL,
  merchant_name text NULL,
  verify_result jsonb NOT NULL DEFAULT '{}'::jsonb,
  uploaded_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz NULL,
  deactivated_at timestamptz NULL
);

ALTER TABLE public.store_duitnow_qr_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_duitnow_qr_history FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.store_duitnow_qr_history TO service_role;

-- 5. Expose QR verification fields in hitpay_admin_settings_view() without secrets.
CREATE OR REPLACE FUNCTION public.hitpay_admin_settings_view()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'mode', (SELECT s.mode FROM public.hitpay_settings s WHERE s.id = 1),
    'mode_updated_at', (SELECT s.updated_at FROM public.hitpay_settings s WHERE s.id = 1),
    'mode_updated_by', (SELECT s.updated_by FROM public.hitpay_settings s WHERE s.id = 1),
    'hitpay_enabled', (SELECT s.hitpay_enabled FROM public.hitpay_settings s WHERE s.id = 1),
    'whatsapp_enabled', (SELECT s.whatsapp_enabled FROM public.hitpay_settings s WHERE s.id = 1),
    'duitnow_enabled', (SELECT s.duitnow_enabled FROM public.hitpay_settings s WHERE s.id = 1),
    'whatsapp_number', (SELECT s.whatsapp_number FROM public.hitpay_settings s WHERE s.id = 1),
    'duitnow_qr_image_url', (SELECT s.duitnow_qr_image_url FROM public.hitpay_settings s WHERE s.id = 1),
    'duitnow_account_name', (SELECT s.duitnow_account_name FROM public.hitpay_settings s WHERE s.id = 1),
    'duitnow_account_number', (SELECT s.duitnow_account_number FROM public.hitpay_settings s WHERE s.id = 1),
    'duitnow_qr_verified_at', (SELECT s.duitnow_qr_verified_at FROM public.hitpay_settings s WHERE s.id = 1),
    'duitnow_qr_merchant_name', (SELECT s.duitnow_qr_merchant_name FROM public.hitpay_settings s WHERE s.id = 1),
    'sandbox_webhook_url', (SELECT s.sandbox_webhook_url FROM public.hitpay_settings s WHERE s.id = 1),
    'live_webhook_url', (SELECT s.live_webhook_url FROM public.hitpay_settings s WHERE s.id = 1),
    'domain_rules', (SELECT s.domain_rules FROM public.hitpay_settings s WHERE s.id = 1),
    'slots', coalesce(
      (SELECT jsonb_object_agg(m.slot, jsonb_build_object('last4', m.last4, 'set_at', m.set_at, 'set_by', m.set_by))
         FROM public.hitpay_secret_meta m),
      '{}'::jsonb
    )
  )
$$;

REVOKE ALL ON FUNCTION public.hitpay_admin_settings_view() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_admin_settings_view() TO service_role;

-- 6. M1 amendment (A1 §4e, D11): duitnow_ready requires verified QR + account_name (account_number optional).
CREATE OR REPLACE FUNCTION public.sync_public_payment_methods()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_hitpay_ready boolean;
  v_duitnow_ready boolean;
  v_whatsapp_ready boolean;
BEGIN
  v_hitpay_ready := NEW.hitpay_enabled AND (
    NEW.mode = 'sandbox'
    OR (
      EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_api_key')
      AND EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_salt')
    )
  );

  v_duitnow_ready := NEW.duitnow_enabled
    AND nullif(btrim(coalesce(NEW.duitnow_qr_image_url, '')), '') IS NOT NULL
    AND NEW.duitnow_qr_verified_at IS NOT NULL
    AND nullif(btrim(coalesce(NEW.duitnow_account_name, '')), '') IS NOT NULL;

  v_whatsapp_ready := NEW.whatsapp_enabled
    AND length(regexp_replace(coalesce(NEW.whatsapp_number, ''), '\D', '', 'g')) BETWEEN 10 AND 15;

  INSERT INTO public.public_payment_methods (
    id,
    hitpay_enabled,
    whatsapp_enabled,
    duitnow_enabled,
    hitpay_ready,
    duitnow_ready,
    whatsapp_ready,
    whatsapp_number,
    duitnow_qr_image_url,
    duitnow_account_name,
    duitnow_account_number,
    domain_rules,
    updated_at
  )
  VALUES (
    1,
    NEW.hitpay_enabled,
    NEW.whatsapp_enabled,
    NEW.duitnow_enabled,
    v_hitpay_ready,
    v_duitnow_ready,
    v_whatsapp_ready,
    NEW.whatsapp_number,
    NEW.duitnow_qr_image_url,
    NEW.duitnow_account_name,
    NEW.duitnow_account_number,
    NEW.domain_rules,
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    hitpay_enabled = EXCLUDED.hitpay_enabled,
    whatsapp_enabled = EXCLUDED.whatsapp_enabled,
    duitnow_enabled = EXCLUDED.duitnow_enabled,
    hitpay_ready = EXCLUDED.hitpay_ready,
    duitnow_ready = EXCLUDED.duitnow_ready,
    whatsapp_ready = EXCLUDED.whatsapp_ready,
    whatsapp_number = EXCLUDED.whatsapp_number,
    duitnow_qr_image_url = EXCLUDED.duitnow_qr_image_url,
    duitnow_account_name = EXCLUDED.duitnow_account_name,
    duitnow_account_number = EXCLUDED.duitnow_account_number,
    domain_rules = EXCLUDED.domain_rules,
    updated_at = now();

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_public_payment_methods() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sync_public_payment_methods ON public.hitpay_settings;
CREATE TRIGGER sync_public_payment_methods
  AFTER INSERT OR UPDATE OF
    mode,
    updated_at,
    hitpay_enabled,
    whatsapp_enabled,
    duitnow_enabled,
    whatsapp_number,
    duitnow_qr_image_url,
    duitnow_qr_verified_at,
    duitnow_account_name,
    duitnow_account_number,
    domain_rules
  ON public.hitpay_settings
  FOR EACH ROW EXECUTE FUNCTION public.sync_public_payment_methods();

-- Re-sync projection after M4 changes.
UPDATE public.hitpay_settings SET mode = mode WHERE id = 1;

-- 7. Realtime publication membership for instant sync (FR-028-111).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'public_payment_methods'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.public_payment_methods';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'products'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.products';
  END IF;
END $$;
