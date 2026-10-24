-- 20261024100000 · C2-05 HitPay admin payment settings (owner: sandbox/live switch and keys from /admin/payments).
--
-- Forward-only and idempotent. Keys live ONLY in Supabase Vault (vault.secrets). They are written and read
-- through SECURITY DEFINER functions that only service_role may execute. No key or salt is stored in a table
-- column, an audit row, a log line or a function result (the admin view returns presence and a last-four
-- fragment for API keys only). Every mode change is written to admin_audit_log.
--
-- Mode resolution order is implemented in src/lib/hitpay-runtime.server.ts: this row first, then the
-- HITPAY_MODE env var when no row exists. Live needs both live Vault secrets AND a passing connectivity check,
-- and the database refuses it unless the caller passes p_live_check = 'ok' (defence in depth).
--
-- Evidence class: LOCAL_TESTED (PGlite, src/test/022-c2-hitpay-settings.pglite.test.ts). NOT applied live.
SET lock_timeout = '8s';

-- 1. Mode row (singleton). Absent row = "no owner choice yet" and the env var decides.
CREATE TABLE IF NOT EXISTS public.hitpay_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  mode text NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox', 'live')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.hitpay_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read hitpay settings" ON public.hitpay_settings;
CREATE POLICY "Admins read hitpay settings" ON public.hitpay_settings
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));
REVOKE ALL ON public.hitpay_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hitpay_settings TO authenticated;
GRANT ALL ON public.hitpay_settings TO service_role;

-- 2. Secret metadata. One row per Vault slot. NO secret value is ever stored here.
--    last4 is kept for the two API keys only; a salt is a signing secret, so it shows "set" with no fragment.
CREATE TABLE IF NOT EXISTS public.hitpay_secret_meta (
  slot text PRIMARY KEY CHECK (slot IN ('sandbox_api_key', 'sandbox_salt', 'live_api_key', 'live_salt')),
  last4 text CHECK (last4 IS NULL OR char_length(last4) = 4),
  set_at timestamptz NOT NULL DEFAULT now(),
  set_by uuid
);
ALTER TABLE public.hitpay_secret_meta ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read hitpay secret meta" ON public.hitpay_secret_meta;
CREATE POLICY "Admins read hitpay secret meta" ON public.hitpay_secret_meta
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));
REVOKE ALL ON public.hitpay_secret_meta FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hitpay_secret_meta TO authenticated;
GRANT ALL ON public.hitpay_secret_meta TO service_role;

-- 3. Write one secret into Vault and its metadata row. Slot is validated; the value is never echoed.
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
  IF p_slot IS NULL OR p_slot NOT IN ('sandbox_api_key', 'sandbox_salt', 'live_api_key', 'live_salt') THEN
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

  v_last4 := CASE WHEN p_slot IN ('sandbox_api_key', 'live_api_key') THEN right(v_value, 4) ELSE NULL END;
  INSERT INTO public.hitpay_secret_meta (slot, last4, set_at, set_by)
  VALUES (p_slot, v_last4, now(), p_actor)
  ON CONFLICT (slot) DO UPDATE SET last4 = EXCLUDED.last4, set_at = EXCLUDED.set_at, set_by = EXCLUDED.set_by;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'hitpay.secret_set', 'hitpay_secret', p_slot, jsonb_build_object('slot', p_slot));

  RETURN jsonb_build_object('slot', p_slot, 'last4', v_last4);
END;
$$;

REVOKE ALL ON FUNCTION public.hitpay_admin_set_secret(text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_admin_set_secret(text, text, uuid) TO service_role;

-- 4. Runtime read: the key AND salt for one mode, or NULL when either is missing. All-or-nothing, so a Vault
--    key is never paired with an env salt from a different account.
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
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('sandbox', 'live') THEN
    RETURN NULL;
  END IF;
  SELECT d.decrypted_secret INTO v_key FROM vault.decrypted_secrets d WHERE d.name = 'hitpay_' || p_mode || '_api_key';
  SELECT d.decrypted_secret INTO v_salt FROM vault.decrypted_secrets d WHERE d.name = 'hitpay_' || p_mode || '_salt';
  IF nullif(btrim(coalesce(v_key, '')), '') IS NULL OR nullif(btrim(coalesce(v_salt, '')), '') IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('api_key', v_key, 'salt', v_salt);
END;
$$;

REVOKE ALL ON FUNCTION public.hitpay_runtime_credentials(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_runtime_credentials(text) TO service_role;

-- 5. Runtime mode: the owner's row, or NULL when no row has been written (the env var decides then).
CREATE OR REPLACE FUNCTION public.hitpay_runtime_mode()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT s.mode FROM public.hitpay_settings s WHERE s.id = 1
$$;

REVOKE ALL ON FUNCTION public.hitpay_runtime_mode() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_runtime_mode() TO service_role;

-- 6. Switch the mode. LIVE needs both live Vault secrets and p_live_check = 'ok' (the server ran the HitPay
--    connectivity probe with the live key). Sandbox needs nothing. Every change is audited without secrets.
CREATE OR REPLACE FUNCTION public.hitpay_admin_set_mode(p_mode text, p_actor uuid, p_live_check text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_previous text;
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('sandbox', 'live') THEN
    RAISE EXCEPTION 'HITPAY_MODE_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_actor IS NULL THEN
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

REVOKE ALL ON FUNCTION public.hitpay_admin_set_mode(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_admin_set_mode(text, uuid, text) TO service_role;

-- 7. Admin view: mode plus per-slot presence (last four for API keys only). No secret value, ever.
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
    'slots', coalesce(
      (SELECT jsonb_object_agg(m.slot, jsonb_build_object('last4', m.last4, 'set_at', m.set_at, 'set_by', m.set_by))
         FROM public.hitpay_secret_meta m),
      '{}'::jsonb
    )
  )
$$;

REVOKE ALL ON FUNCTION public.hitpay_admin_settings_view() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_admin_settings_view() TO service_role;
