-- 20261031000000 · multi-rail payment orchestration
--
-- Extends the LIVE HitPay authority. It does not create a second settings table:
--   hitpay_settings       = mode + rail flags + domain_rules + public contact fields
--   hitpay_secret_meta    = presence/last4 only
--   vault.secrets         = the actual keys and salts (service-role RPC only)
--
-- The anonymous checkout cannot read hitpay_settings (admin-only RLS), so this
-- migration adds a derived public_payment_methods read model. It contains no
-- mode, key, salt, actor or receipt data. A trigger keeps it in sync.
--
-- Forward-only, idempotent, lock_timeout 8s. No DROP TABLE, no TRUNCATE.
SET lock_timeout = '8s';

-- 1. Extend the existing singleton settings row.
ALTER TABLE public.hitpay_settings
  ADD COLUMN IF NOT EXISTS hitpay_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS whatsapp_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS duitnow_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS whatsapp_number text DEFAULT '+60179242617',
  ADD COLUMN IF NOT EXISTS duitnow_qr_image_url text,
  ADD COLUMN IF NOT EXISTS duitnow_account_name text DEFAULT 'ILWIR SPORTS SDN BHD',
  ADD COLUMN IF NOT EXISTS duitnow_account_number text,
  ADD COLUMN IF NOT EXISTS sandbox_webhook_url text DEFAULT 'https://ilwirsports.app/api/public/webhooks/hitpay',
  ADD COLUMN IF NOT EXISTS live_webhook_url text DEFAULT 'https://ilwirsports.app/api/public/webhooks/hitpay',
  ADD COLUMN IF NOT EXISTS domain_rules jsonb NOT NULL DEFAULT '{
    "store": {"hitpay": true, "whatsapp": true, "duitnow": true},
    "memberships": {"hitpay": true, "whatsapp": false, "duitnow": true},
    "flex_league": {"hitpay": true, "whatsapp": true, "duitnow": true}
  }'::jsonb;

INSERT INTO public.hitpay_settings (id, mode)
VALUES (1, 'sandbox')
ON CONFLICT (id) DO NOTHING;

-- Admin update policy. The existing SELECT policy stays.
DROP POLICY IF EXISTS "Admins update hitpay settings" ON public.hitpay_settings;
CREATE POLICY "Admins update hitpay settings" ON public.hitpay_settings
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 2. Anonymous-safe derived read model. No mode, no secrets, no actor.
CREATE TABLE IF NOT EXISTS public.public_payment_methods (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  hitpay_enabled boolean NOT NULL DEFAULT true,
  whatsapp_enabled boolean NOT NULL DEFAULT true,
  duitnow_enabled boolean NOT NULL DEFAULT true,
  whatsapp_number text,
  duitnow_qr_image_url text,
  duitnow_account_name text,
  duitnow_account_number text,
  domain_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.public_payment_methods ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public reads payment methods" ON public.public_payment_methods;
CREATE POLICY "Public reads payment methods" ON public.public_payment_methods
  FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.public_payment_methods FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_payment_methods TO anon, authenticated;
GRANT ALL ON public.public_payment_methods TO service_role;

CREATE OR REPLACE FUNCTION public.sync_public_payment_methods()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.public_payment_methods (
    id, hitpay_enabled, whatsapp_enabled, duitnow_enabled,
    whatsapp_number, duitnow_qr_image_url, duitnow_account_name,
    duitnow_account_number, domain_rules, updated_at
  )
  VALUES (
    1, NEW.hitpay_enabled, NEW.whatsapp_enabled, NEW.duitnow_enabled,
    NEW.whatsapp_number, NEW.duitnow_qr_image_url, NEW.duitnow_account_name,
    NEW.duitnow_account_number, NEW.domain_rules, now()
  )
  ON CONFLICT (id) DO UPDATE SET
    hitpay_enabled = EXCLUDED.hitpay_enabled,
    whatsapp_enabled = EXCLUDED.whatsapp_enabled,
    duitnow_enabled = EXCLUDED.duitnow_enabled,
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
    hitpay_enabled, whatsapp_enabled, duitnow_enabled,
    whatsapp_number, duitnow_qr_image_url, duitnow_account_name,
    duitnow_account_number, domain_rules
  ON public.hitpay_settings
  FOR EACH ROW EXECUTE FUNCTION public.sync_public_payment_methods();

INSERT INTO public.public_payment_methods (
  id, hitpay_enabled, whatsapp_enabled, duitnow_enabled,
  whatsapp_number, duitnow_qr_image_url, duitnow_account_name,
  duitnow_account_number, domain_rules, updated_at
)
SELECT
  1, s.hitpay_enabled, s.whatsapp_enabled, s.duitnow_enabled,
  s.whatsapp_number, s.duitnow_qr_image_url, s.duitnow_account_name,
  s.duitnow_account_number, s.domain_rules, now()
FROM public.hitpay_settings s WHERE s.id = 1
ON CONFLICT (id) DO UPDATE SET
  hitpay_enabled = EXCLUDED.hitpay_enabled,
  whatsapp_enabled = EXCLUDED.whatsapp_enabled,
  duitnow_enabled = EXCLUDED.duitnow_enabled,
  whatsapp_number = EXCLUDED.whatsapp_number,
  duitnow_qr_image_url = EXCLUDED.duitnow_qr_image_url,
  duitnow_account_name = EXCLUDED.duitnow_account_name,
  duitnow_account_number = EXCLUDED.duitnow_account_number,
  domain_rules = EXCLUDED.domain_rules,
  updated_at = now();

-- 3. Public RPC. Safe fields only.
CREATE OR REPLACE FUNCTION public.get_public_payment_methods()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'hitpay_enabled', p.hitpay_enabled,
    'whatsapp_enabled', p.whatsapp_enabled,
    'duitnow_enabled', p.duitnow_enabled,
    'whatsapp_number', p.whatsapp_number,
    'duitnow_qr_image_url', p.duitnow_qr_image_url,
    'duitnow_account_name', p.duitnow_account_name,
    'duitnow_account_number', p.duitnow_account_number,
    'domain_rules', p.domain_rules,
    'updated_at', p.updated_at
  )
  FROM public.public_payment_methods p
  WHERE p.id = 1
$$;
REVOKE ALL ON FUNCTION public.get_public_payment_methods() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_payment_methods() TO anon, authenticated, service_role;

-- 4. Admin mutations. Service-role callers pass the authenticated actor; the
-- function checks that actor still holds admin before any write.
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

CREATE OR REPLACE FUNCTION public.admin_update_payment_rail(
  p_actor uuid, p_rail text, p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_rail IS NULL OR p_rail NOT IN ('hitpay', 'whatsapp', 'duitnow') THEN
    RAISE EXCEPTION 'PAYMENT_RAIL_INVALID' USING ERRCODE = '22023';
  END IF;

  UPDATE public.hitpay_settings
  SET
    hitpay_enabled = CASE WHEN p_rail = 'hitpay' THEN p_enabled ELSE hitpay_enabled END,
    whatsapp_enabled = CASE WHEN p_rail = 'whatsapp' THEN p_enabled ELSE whatsapp_enabled END,
    duitnow_enabled = CASE WHEN p_rail = 'duitnow' THEN p_enabled ELSE duitnow_enabled END,
    updated_at = now(),
    updated_by = p_actor
  WHERE id = 1;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'payment.rail_mode_toggled', 'hitpay_settings', p_rail,
          jsonb_build_object('rail', p_rail, 'enabled', p_enabled));

  RETURN jsonb_build_object('rail', p_rail, 'enabled', p_enabled);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_update_payment_rail(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_payment_rail(uuid, text, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_update_domain_rule(
  p_actor uuid, p_domain text, p_rail text, p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_domain IS NULL OR p_domain NOT IN ('store', 'memberships', 'flex_league') THEN
    RAISE EXCEPTION 'PAYMENT_DOMAIN_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_rail IS NULL OR p_rail NOT IN ('hitpay', 'whatsapp', 'duitnow') THEN
    RAISE EXCEPTION 'PAYMENT_RAIL_INVALID' USING ERRCODE = '22023';
  END IF;

  UPDATE public.hitpay_settings
  SET domain_rules = jsonb_set(
        domain_rules,
        ARRAY[p_domain, p_rail],
        to_jsonb(p_enabled),
        true
      ),
      updated_at = now(),
      updated_by = p_actor
  WHERE id = 1;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'payment.domain_rule_updated', 'hitpay_settings', p_domain || ':' || p_rail,
          jsonb_build_object('domain', p_domain, 'rail', p_rail, 'enabled', p_enabled));

  RETURN jsonb_build_object('domain', p_domain, 'rail', p_rail, 'enabled', p_enabled);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_update_domain_rule(uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_domain_rule(uuid, text, text, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_update_whatsapp_duitnow(
  p_actor uuid,
  p_whatsapp_number text,
  p_duitnow_account_name text,
  p_duitnow_account_number text,
  p_duitnow_qr_image_url text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_whatsapp_number IS NOT NULL AND p_whatsapp_number !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'WHATSAPP_NUMBER_INVALID' USING ERRCODE = '22023';
  END IF;

  UPDATE public.hitpay_settings
  SET whatsapp_number = NULLIF(btrim(p_whatsapp_number), ''),
      duitnow_account_name = NULLIF(btrim(p_duitnow_account_name), ''),
      duitnow_account_number = NULLIF(btrim(p_duitnow_account_number), ''),
      duitnow_qr_image_url = NULLIF(btrim(p_duitnow_qr_image_url), ''),
      updated_at = now(),
      updated_by = p_actor
  WHERE id = 1;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'payment.whatsapp_duitnow_updated', 'hitpay_settings', '1',
          jsonb_build_object('updated', true));

  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_update_whatsapp_duitnow(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_whatsapp_duitnow(uuid, text, text, text, text) TO service_role;

-- 5. Receipt OCR fields on the real payments table. provider_ref already holds
-- the DuitNow receipt storage path; do not duplicate it.
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS receipt_ocr jsonb,
  ADD COLUMN IF NOT EXISTS receipt_confidence text,
  ADD COLUMN IF NOT EXISTS receipt_analyzed_at timestamptz,
  ADD COLUMN IF NOT EXISTS receipt_status text;

-- 6. Realtime. payment_audit_logs is already published; add the settings,
-- public projection, orders and payments. RLS still decides who receives rows.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'hitpay_settings'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.hitpay_settings';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'public_payment_methods'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.public_payment_methods';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.orders';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'payments'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.payments';
  END IF;
END $$;
