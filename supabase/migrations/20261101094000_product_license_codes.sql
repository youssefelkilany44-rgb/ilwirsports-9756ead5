-- 20261101094000 · Spec 028 M5 (T104): Encrypted product license codes & atomic fulfilment assignment
--
-- Forward-only, idempotent, lock_timeout = 8s. No DROP TABLE, no TRUNCATE.
-- Codes are stored encrypted via pgcrypto + Supabase Vault key ('product_license_codes_key')
-- and deduplicated per product via sha256(code). Never stored or logged in plaintext.

SET lock_timeout = '8s';

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. Allow 'awaiting_code' on product_entitlements when license pool is exhausted (T104).
ALTER TABLE public.product_entitlements
  DROP CONSTRAINT IF EXISTS product_entitlements_status_check;

ALTER TABLE public.product_entitlements
  ADD CONSTRAINT product_entitlements_status_check
  CHECK (status IN ('active', 'revoked', 'awaiting_code'));

-- 2. Encrypted license code pool (A1 §M5).
CREATE TABLE IF NOT EXISTS public.product_license_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  code_ciphertext text NOT NULL,
  code_hash text NOT NULL,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'assigned', 'revoked')),
  entitlement_id uuid NULL REFERENCES public.product_entitlements(id),
  assigned_at timestamptz NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, code_hash)
);

CREATE INDEX IF NOT EXISTS product_license_codes_avail_idx
  ON public.product_license_codes (product_id, created_at ASC)
  WHERE status = 'available';

CREATE INDEX IF NOT EXISTS product_license_codes_entitlement_idx
  ON public.product_license_codes (entitlement_id)
  WHERE entitlement_id IS NOT NULL;

ALTER TABLE public.product_license_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_license_codes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.product_license_codes TO service_role;

-- 3. Internal Vault key helper (service_role / SECURITY DEFINER internal only).
CREATE OR REPLACE FUNCTION public._license_codes_encryption_key()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_key text;
BEGIN
  SELECT d.decrypted_secret INTO v_key
    FROM vault.decrypted_secrets d
   WHERE d.name = 'product_license_codes_key'
   LIMIT 1;

  IF nullif(btrim(coalesce(v_key, '')), '') IS NULL THEN
    v_key := encode(extensions.gen_random_bytes(32), 'hex');
    PERFORM vault.create_secret(
      v_key,
      'product_license_codes_key',
      'Symmetric encryption key for public.product_license_codes'
    );
  END IF;

  RETURN v_key;
END;
$$;

REVOKE ALL ON FUNCTION public._license_codes_encryption_key() FROM PUBLIC, anon, authenticated, service_role;

-- 4. Admin batch insert of encrypted license codes (≤ 5000 per call).
CREATE OR REPLACE FUNCTION public.admin_add_product_license_codes(
  p_actor uuid,
  p_product_id uuid,
  p_codes text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_key text;
  v_raw text;
  v_trimmed text;
  v_hash text;
  v_cipher text;
  v_added integer := 0;
  v_duplicates integer := 0;
  v_inserted uuid;
BEGIN
  IF p_actor IS NULL OR NOT public.is_staff(p_actor) THEN
    RAISE EXCEPTION 'STAFF_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'PRODUCT_REQUIRED' USING ERRCODE = '22023';
  END IF;
  IF p_codes IS NULL OR coalesce(array_length(p_codes, 1), 0) = 0 THEN
    RETURN jsonb_build_object('added', 0, 'duplicates', 0);
  END IF;
  IF array_length(p_codes, 1) > 5000 THEN
    RAISE EXCEPTION 'TOO_MANY_CODES' USING ERRCODE = '22023';
  END IF;

  v_key := public._license_codes_encryption_key();

  FOREACH v_raw IN ARRAY p_codes LOOP
    v_trimmed := btrim(coalesce(v_raw, ''));
    IF v_trimmed = '' THEN
      CONTINUE;
    END IF;
    v_hash := encode(sha256(convert_to(v_trimmed, 'UTF8')), 'hex');
    v_cipher := encode(extensions.pgp_sym_encrypt(v_trimmed, v_key), 'base64');

    v_inserted := NULL;
    INSERT INTO public.product_license_codes (
      product_id, code_ciphertext, code_hash, status, created_by
    )
    VALUES (
      p_product_id, v_cipher, v_hash, 'available', p_actor
    )
    ON CONFLICT (product_id, code_hash) DO NOTHING
    RETURNING id INTO v_inserted;

    IF v_inserted IS NOT NULL THEN
      v_added := v_added + 1;
    ELSE
      v_duplicates := v_duplicates + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('added', v_added, 'duplicates', v_duplicates);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_add_product_license_codes(uuid, uuid, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_add_product_license_codes(uuid, uuid, text[]) TO service_role;

-- 5. Update grant_product_entitlements_for_order(_order_id) so license_code products
--    atomically claim one code via FOR UPDATE SKIP LOCKED inside the same transaction,
--    or mark the entitlement 'awaiting_code' if the pool is exhausted (T104).
CREATE OR REPLACE FUNCTION public.grant_product_entitlements_for_order(_order_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  _user_id uuid;
  _email_hash text;
  _row RECORD;
  _ent_id uuid;
  _code_id uuid;
  _granted integer := 0;
BEGIN
  SELECT o.user_id,
         CASE
           WHEN o.user_id IS NULL AND o.guest_email IS NOT NULL
             THEN encode(sha256(convert_to(lower(btrim(o.guest_email)), 'UTF8')), 'hex')
           ELSE NULL
         END
    INTO _user_id, _email_hash
    FROM public.orders o
   WHERE o.id = _order_id
     AND o.status = 'paid';

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  FOR _row IN
    SELECT oi.id AS order_item_id,
           pv.product_id,
           coalesce(p.metadata->>'digital_type', '') AS digital_type
      FROM public.order_items oi
      JOIN public.product_variants pv ON pv.id = oi.variant_id
      JOIN public.products p ON p.id = pv.product_id
     WHERE oi.order_id = _order_id
       AND (
         COALESCE(
           p.delivery_method,
           CASE WHEN p.product_kind = 'digital_download' THEN 'download' ELSE 'shipping' END
         ) = 'download'
         OR coalesce(p.metadata->>'digital_type', '') = 'license_code'
       )
  LOOP
    _ent_id := NULL;
    INSERT INTO public.product_entitlements
      (product_id, order_id, order_item_id, user_id, email_hash, status, downloads_used)
    VALUES
      (_row.product_id, _order_id, _row.order_item_id, _user_id, _email_hash, 'active', 0)
    ON CONFLICT (order_item_id) DO NOTHING
    RETURNING id INTO _ent_id;

    IF _ent_id IS NOT NULL THEN
      _granted := _granted + 1;
    ELSE
      SELECT pe.id INTO _ent_id
        FROM public.product_entitlements pe
       WHERE pe.order_item_id = _row.order_item_id;
    END IF;

    IF _ent_id IS NOT NULL AND _row.digital_type = 'license_code' THEN
      -- Idempotent: skip if already assigned a license code.
      IF NOT EXISTS (
        SELECT 1 FROM public.product_license_codes plc
         WHERE plc.entitlement_id = _ent_id AND plc.status = 'assigned'
      ) THEN
        _code_id := NULL;
        SELECT plc.id INTO _code_id
          FROM public.product_license_codes plc
         WHERE plc.product_id = _row.product_id
           AND plc.status = 'available'
         ORDER BY plc.created_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT 1;

        IF _code_id IS NOT NULL THEN
          UPDATE public.product_license_codes
             SET status = 'assigned',
                 entitlement_id = _ent_id,
                 assigned_at = now()
           WHERE id = _code_id;

          UPDATE public.product_entitlements
             SET status = 'active'
           WHERE id = _ent_id AND status = 'awaiting_code';
        ELSE
          UPDATE public.product_entitlements
             SET status = 'awaiting_code'
           WHERE id = _ent_id AND status = 'active';
        END IF;
      END IF;
    END IF;
  END LOOP;

  RETURN _granted;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_product_entitlements_for_order(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_product_entitlements_for_order(uuid) TO service_role;

-- 6. Buyer reveal RPC: verifies entitlement ownership (authenticated user or valid guest_token).
CREATE OR REPLACE FUNCTION public.reveal_product_license_code(
  p_entitlement_id uuid,
  p_caller_user_id uuid DEFAULT NULL,
  p_guest_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ent RECORD;
  v_cipher text;
  v_plain text;
  v_key text;
BEGIN
  SELECT pe.id, pe.user_id, pe.order_id, pe.status, pe.email_hash,
         o.user_id AS order_user_id, o.guest_email, o.guest_token, o.guest_expires_at
    INTO v_ent
    FROM public.product_entitlements pe
    LEFT JOIN public.orders o ON o.id = pe.order_id
   WHERE pe.id = p_entitlement_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'entitlement_not_found');
  END IF;

  IF v_ent.status = 'revoked' THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'entitlement_revoked');
  END IF;

  IF (
    (p_caller_user_id IS NOT NULL AND v_ent.user_id = p_caller_user_id)
    OR (
      -- The entitlement's guest hash is written only while the order is
      -- unowned; account linking preserves it for the original receipt token.
      nullif(btrim(coalesce(v_ent.guest_email, '')), '') IS NOT NULL
      AND v_ent.email_hash = encode(sha256(convert_to(lower(btrim(v_ent.guest_email)), 'UTF8')), 'hex')
      AND (v_ent.user_id IS NULL OR
           (v_ent.order_user_id IS NOT NULL AND v_ent.user_id = v_ent.order_user_id))
      AND nullif(btrim(coalesce(p_guest_token, '')), '') IS NOT NULL
      AND v_ent.guest_token IS NOT NULL
      AND v_ent.guest_token::text = btrim(p_guest_token)
      AND v_ent.guest_expires_at IS NOT NULL
      AND v_ent.guest_expires_at > now()
    )
  ) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'forbidden');
  END IF;

  IF v_ent.status = 'awaiting_code' THEN
    RETURN jsonb_build_object('ok', true, 'status', 'awaiting_code', 'license_code', NULL);
  END IF;

  SELECT plc.code_ciphertext INTO v_cipher
    FROM public.product_license_codes plc
   WHERE plc.entitlement_id = v_ent.id
     AND plc.status = 'assigned'
   LIMIT 1;

  IF v_cipher IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'status', 'awaiting_code', 'license_code', NULL);
  END IF;

  v_key := public._license_codes_encryption_key();
  v_plain := extensions.pgp_sym_decrypt(decode(v_cipher, 'base64'), v_key);

  RETURN jsonb_build_object('ok', true, 'status', 'active', 'license_code', v_plain);
END;
$$;

REVOKE ALL ON FUNCTION public.reveal_product_license_code(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reveal_product_license_code(uuid, uuid, text) TO service_role;
