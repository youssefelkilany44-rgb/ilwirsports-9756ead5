-- 20261202040000 · R166 Pre-Live Closure:
--   1. Public Meta/TikTok Pixel ID columns on store_settings (regex-validated)
--   2. Vault-backed write-only Ad Conversion API secrets (ad_secret_meta +
--      admin_set_ad_conversion_secret_v1 + ad_runtime_conversion_credentials_v1)
--   3. Public storage bucket MIME whitelist & size-limit hardening (no raw SVG XSS)
SET lock_timeout = '8s';

-- 1. Public Pixel IDs on store_settings (public browser identifiers only; never secrets)
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS meta_pixel_id text,
  ADD COLUMN IF NOT EXISTS tiktok_pixel_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'store_settings_meta_pixel_id_check'
  ) THEN
    ALTER TABLE public.store_settings
      ADD CONSTRAINT store_settings_meta_pixel_id_check
      CHECK (meta_pixel_id IS NULL OR meta_pixel_id ~ '^[0-9]{5,24}$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'store_settings_tiktok_pixel_id_check'
  ) THEN
    ALTER TABLE public.store_settings
      ADD CONSTRAINT store_settings_tiktok_pixel_id_check
      CHECK (tiktok_pixel_id IS NULL OR tiktok_pixel_id ~ '^[A-Za-z0-9_-]{6,40}$');
  END IF;
END $$;

-- 2. Vault-backed Ad Conversion API secret metadata (NO secret values stored here)
CREATE TABLE IF NOT EXISTS public.ad_secret_meta (
  slot text PRIMARY KEY CHECK (slot IN ('meta_capi_access_token', 'tiktok_events_api_token')),
  last4 text CHECK (last4 IS NULL OR char_length(last4) = 4),
  set_at timestamptz NOT NULL DEFAULT now(),
  set_by uuid
);
ALTER TABLE public.ad_secret_meta ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read ad secret meta" ON public.ad_secret_meta;
CREATE POLICY "Admins read ad secret meta" ON public.ad_secret_meta
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));
REVOKE ALL ON public.ad_secret_meta FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ad_secret_meta TO authenticated;
GRANT ALL ON public.ad_secret_meta TO service_role;

-- 3. Write-only SECURITY DEFINER RPC to store CAPI tokens in Supabase Vault
CREATE OR REPLACE FUNCTION public.admin_set_ad_conversion_secret_v1(
  p_slot text,
  p_value text,
  p_actor uuid
)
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
  IF p_slot IS NULL OR p_slot NOT IN ('meta_capi_access_token', 'tiktok_events_api_token') THEN
    RAISE EXCEPTION 'AD_SECRET_SLOT_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'AD_SECRET_ACTOR_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_value) < 8 OR char_length(v_value) > 1024 OR v_value ~ '\s' THEN
    RAISE EXCEPTION 'AD_SECRET_VALUE_INVALID' USING ERRCODE = '22023';
  END IF;

  v_name := 'ad_' || p_slot;
  SELECT s.id INTO v_id FROM vault.secrets s WHERE s.name = v_name;
  IF v_id IS NULL THEN
    PERFORM vault.create_secret(v_value, v_name, 'ILWIR Ad Conversion ' || p_slot || ' (admin store settings)');
  ELSE
    PERFORM vault.update_secret(v_id, v_value, v_name, 'ILWIR Ad Conversion ' || p_slot || ' (admin store settings)');
  END IF;

  v_last4 := right(v_value, 4);
  INSERT INTO public.ad_secret_meta (slot, last4, set_at, set_by)
  VALUES (p_slot, v_last4, now(), p_actor)
  ON CONFLICT (slot) DO UPDATE SET last4 = EXCLUDED.last4, set_at = EXCLUDED.set_at, set_by = EXCLUDED.set_by;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'ads.secret_set', 'ad_secret', p_slot, jsonb_build_object('slot', p_slot, 'last4', v_last4));

  RETURN jsonb_build_object('slot', p_slot, 'last4', v_last4);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_ad_conversion_secret_v1(text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_ad_conversion_secret_v1(text, text, uuid) TO service_role;

-- 4. Runtime read of CAPI tokens from Vault (service_role only)
CREATE OR REPLACE FUNCTION public.ad_runtime_conversion_credentials_v1()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
DECLARE
  v_meta text;
  v_tiktok text;
BEGIN
  SELECT d.decrypted_secret INTO v_meta FROM vault.decrypted_secrets d WHERE d.name = 'ad_meta_capi_access_token';
  SELECT d.decrypted_secret INTO v_tiktok FROM vault.decrypted_secrets d WHERE d.name = 'ad_tiktok_events_api_token';
  RETURN jsonb_build_object(
    'meta_capi_access_token', nullif(btrim(coalesce(v_meta, '')), ''),
    'tiktok_events_api_token', nullif(btrim(coalesce(v_tiktok, '')), '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ad_runtime_conversion_credentials_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ad_runtime_conversion_credentials_v1() TO service_role;

-- 5. Public storage bucket hardening: block raw SVG XSS & set explicit MIME + byte limits
UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'],
  file_size_limit = 26214400
WHERE id = 'club-media';

UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'],
  file_size_limit = 5242880
WHERE id = 'avatars';

UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon'],
  file_size_limit = 5242880
WHERE id = 'branding';

UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'],
  file_size_limit = 26214400
WHERE id = 'store-assets';

UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'],
  file_size_limit = 10485760
WHERE id = 'venue-photos';
