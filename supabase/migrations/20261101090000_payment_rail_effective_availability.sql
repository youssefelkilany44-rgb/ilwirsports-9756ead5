-- 20261101090000 · Spec 028 M1 (T013): Payment rail effective availability & standby salts
--
-- Forward-only, idempotent, lock_timeout = 8s. No DROP TABLE, no TRUNCATE.
-- Verified against live 30f83fcd-12f5-4c50-9ee3-df47d5332543 in T003:
--   - public.sync_public_payment_methods() is a RETURNS trigger function on public.hitpay_settings.
--   - public.get_public_payment_methods() RETURNS jsonb.
--   - public.hitpay_secret_meta currently has 0 rows in sandbox (env fallback), so sandbox
--     readiness reflects hitpay_enabled while live readiness requires live_api_key + live_salt in Vault meta.

SET lock_timeout = '8s';

-- 1. Effective readiness columns on public_payment_methods.
ALTER TABLE public.public_payment_methods
  ADD COLUMN IF NOT EXISTS hitpay_ready   boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS duitnow_ready  boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_ready boolean NOT NULL DEFAULT false;

-- 2. Extend hitpay_secret_meta & Vault RPCs for standby webhook salts + masked last4 summaries (T010, T012, T022).
ALTER TABLE public.hitpay_secret_meta
  DROP CONSTRAINT IF EXISTS hitpay_secret_meta_slot_check;

ALTER TABLE public.hitpay_secret_meta
  ADD CONSTRAINT hitpay_secret_meta_slot_check CHECK (
    slot IN (
      'sandbox_api_key',
      'sandbox_salt',
      'sandbox_standby_salt',
      'live_api_key',
      'live_salt',
      'live_standby_salt'
    )
  );

CREATE OR REPLACE FUNCTION public.hitpay_admin_set_secret(p_slot text, p_value text, p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text;
  v_id uuid;
  v_value text := btrim(coalesce(p_value, ''));
  v_last4 text;
BEGIN
  IF p_slot IS NULL OR p_slot NOT IN (
    'sandbox_api_key',
    'sandbox_salt',
    'sandbox_standby_salt',
    'live_api_key',
    'live_salt',
    'live_standby_salt'
  ) THEN
    RAISE EXCEPTION 'HITPAY_SLOT_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'HITPAY_ACTOR_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_value) < 8 OR char_length(v_value) > 512 OR v_value ~ '\s' THEN
    RAISE EXCEPTION 'HITPAY_SECRET_INVALID' USING ERRCODE = '22023';
  END IF;

  v_name := 'hitpay_' || p_slot;
  SELECT s.id INTO v_id FROM vault.secrets s WHERE s.name = v_name;
  IF v_id IS NULL THEN
    PERFORM vault.create_secret(v_value, v_name, 'HitPay ' || p_slot || ' (entered in admin payments)');
  ELSE
    PERFORM vault.update_secret(v_id, v_value, v_name, 'HitPay ' || p_slot || ' (entered in admin payments)');
  END IF;

  v_last4 := right(v_value, 4);
  INSERT INTO public.hitpay_secret_meta (slot, last4, set_at, set_by)
  VALUES (p_slot, v_last4, now(), p_actor)
  ON CONFLICT (slot) DO UPDATE SET last4 = EXCLUDED.last4, set_at = EXCLUDED.set_at, set_by = EXCLUDED.set_by;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor,
    'payment.hitpay_secrets_updated',
    'hitpay_secret',
    p_slot,
    jsonb_build_object('slot', p_slot, 'last4', v_last4)
  );

  -- Refresh public_payment_methods.hitpay_ready when live Vault slots change.
  UPDATE public.hitpay_settings SET updated_at = now() WHERE id = 1;

  RETURN jsonb_build_object('slot', p_slot, 'last4', v_last4);
END;
$$;

REVOKE ALL ON FUNCTION public.hitpay_admin_set_secret(text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_admin_set_secret(text, text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.hitpay_runtime_credentials(p_mode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
DECLARE
  v_key text;
  v_salt text;
  v_standby text;
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('sandbox', 'live') THEN
    RETURN NULL;
  END IF;
  SELECT d.decrypted_secret INTO v_key FROM vault.decrypted_secrets d WHERE d.name = 'hitpay_' || p_mode || '_api_key';
  SELECT d.decrypted_secret INTO v_salt FROM vault.decrypted_secrets d WHERE d.name = 'hitpay_' || p_mode || '_salt';
  SELECT d.decrypted_secret INTO v_standby FROM vault.decrypted_secrets d WHERE d.name = 'hitpay_' || p_mode || '_standby_salt';
  IF nullif(btrim(coalesce(v_key, '')), '') IS NULL OR nullif(btrim(coalesce(v_salt, '')), '') IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'api_key', v_key,
    'salt', v_salt,
    'standby_salt', nullif(btrim(coalesce(v_standby, '')), '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.hitpay_runtime_credentials(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_runtime_credentials(text) TO service_role;

-- 3. Re-create sync_public_payment_methods() trigger function with effective readiness computation.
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
    AND nullif(btrim(coalesce(NEW.duitnow_account_number, '')), '') IS NOT NULL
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
    duitnow_account_name,
    duitnow_account_number,
    domain_rules
  ON public.hitpay_settings
  FOR EACH ROW EXECUTE FUNCTION public.sync_public_payment_methods();

-- 4. Update get_public_payment_methods() (RETURNS jsonb) to include the 3 readiness flags.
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
    'hitpay_ready', p.hitpay_ready,
    'duitnow_ready', p.duitnow_ready,
    'whatsapp_ready', p.whatsapp_ready,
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

-- 5. Re-sync public_payment_methods once via trigger.
UPDATE public.hitpay_settings SET mode = mode WHERE id = 1;
