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
    -- First-time uploads can arrive together. Serialize only initialization,
    -- then re-read after the previous creator commits before making a key.
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('ilwir.product_license_codes_key', 0)
    );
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

-- 5. Refunds revoke rights and release only codes that were never exposed.
-- The buyer reveal returns no plaintext while an entitlement is awaiting_code;
-- complete active entitlements may already have been revealed and stay assigned.
-- Keep the existing trigger, signature, reason and service-only boundary.
CREATE OR REPLACE FUNCTION public.revoke_product_entitlements_for_order(_order_id uuid, _reason text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  _revoked integer;
BEGIN
  -- Refund is called by the order-status trigger, which already owns this row
  -- lock. Lock it here too so direct service-role retries follow the same
  -- order -> entitlement -> code lock sequence as allocation.
  PERFORM 1
    FROM public.orders o
   WHERE o.id = _order_id AND o.status = 'refunded'
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- A reveal holds FOR SHARE on the entitlement. Waiting here lets any active
  -- reveal finish; active rows are never released below. Awaiting rows cannot
  -- reveal partial codes, so their assigned pool rows are safe to return.
  PERFORM pe.id
    FROM public.product_entitlements pe
   WHERE pe.order_id = _order_id
     AND pe.status IN ('active', 'awaiting_code')
   ORDER BY pe.id
   FOR UPDATE;

  UPDATE public.product_license_codes plc
     SET status = 'available',
         entitlement_id = NULL,
         assigned_at = NULL
   WHERE plc.status = 'assigned'
     AND EXISTS (
       SELECT 1
         FROM public.product_entitlements pe
        WHERE pe.id = plc.entitlement_id
          AND pe.order_id = _order_id
          AND pe.status = 'awaiting_code'
     );

  UPDATE public.product_entitlements
     SET status = 'revoked',
         revoked_reason = COALESCE(NULLIF(btrim(_reason), ''), 'refund')
   WHERE order_id = _order_id
     AND status IN ('active', 'awaiting_code');
  GET DIAGNOSTICS _revoked = ROW_COUNT;
  RETURN _revoked;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_product_entitlements_for_order(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_product_entitlements_for_order(uuid, text) TO service_role;

-- One entitlement remains bound to one order item; allocate one distinct code
-- for each purchased unit. A shortage reserves what is available but remains
-- awaiting until a later service retry fills the complete quantity.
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
  _ent_status text;
  _ent_order_id uuid;
  _ent_product_id uuid;
  _allocated integer;
  _new_allocated integer;
  _granted integer := 0;
BEGIN
  -- The paid transition and refund paths already lock the order first. Lock it
  -- before the entitlement and pool on retries too, then read the item quantity.
  SELECT o.user_id,
         CASE
           WHEN o.user_id IS NULL AND o.guest_email IS NOT NULL
             THEN encode(sha256(convert_to(lower(btrim(o.guest_email)), 'UTF8')), 'hex')
           ELSE NULL
         END
    INTO _user_id, _email_hash
    FROM public.orders o
   WHERE o.id = _order_id
     AND o.status IN ('paid', 'packed', 'shipped', 'delivered')
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  FOR _row IN
    SELECT oi.id AS order_item_id, oi.quantity,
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
     ORDER BY oi.id
  LOOP
    IF _row.digital_type = 'license_code' THEN
      -- Recounting after a competing transaction needs a fresh snapshot.
      IF current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'LICENSE_ALLOCATION_READ_COMMITTED_REQUIRED' USING ERRCODE = '25000';
      END IF;
      IF _row.quantity IS NULL OR _row.quantity <= 0 THEN
        RAISE EXCEPTION 'LICENSE_QUANTITY_UNAVAILABLE' USING ERRCODE = '22023';
      END IF;
    END IF;

    _ent_id := NULL;
    INSERT INTO public.product_entitlements
      (product_id, order_id, order_item_id, user_id, email_hash, status, downloads_used)
    VALUES
      (_row.product_id, _order_id, _row.order_item_id, _user_id, _email_hash, 'active', 0)
    ON CONFLICT (order_item_id) DO NOTHING
    RETURNING id INTO _ent_id;

    IF _ent_id IS NOT NULL THEN
      _granted := _granted + 1;
    END IF;

    IF _row.digital_type = 'license_code' THEN
      SELECT pe.id, pe.status, pe.order_id, pe.product_id
        INTO _ent_id, _ent_status, _ent_order_id, _ent_product_id
        FROM public.product_entitlements pe
       WHERE pe.order_item_id = _row.order_item_id
       FOR UPDATE;

      IF NOT FOUND OR _ent_order_id IS DISTINCT FROM _order_id
         OR _ent_product_id IS DISTINCT FROM _row.product_id THEN
        RAISE EXCEPTION 'LICENSE_ENTITLEMENT_BINDING_INVALID' USING ERRCODE = '23514';
      END IF;
      IF _ent_status = 'revoked' THEN
        CONTINUE;
      END IF;

      SELECT count(*)::integer INTO _allocated
        FROM public.product_license_codes plc
       WHERE plc.entitlement_id = _ent_id AND plc.status = 'assigned';

      IF _allocated > _row.quantity OR EXISTS (
        SELECT 1 FROM public.product_license_codes plc
         WHERE plc.entitlement_id = _ent_id AND plc.status = 'assigned'
           AND plc.product_id IS DISTINCT FROM _row.product_id
      ) THEN
        RAISE EXCEPTION 'LICENSE_ALLOCATION_CONFLICT' USING ERRCODE = '23514';
      END IF;

      WITH available AS (
        SELECT plc.id
          FROM public.product_license_codes plc
         WHERE plc.product_id = _row.product_id AND plc.status = 'available'
         ORDER BY plc.created_at, plc.id
         LIMIT (_row.quantity - _allocated)
         FOR UPDATE SKIP LOCKED
      )
      UPDATE public.product_license_codes plc
         SET status = 'assigned', entitlement_id = _ent_id, assigned_at = now()
        FROM available
       WHERE plc.id = available.id AND plc.status = 'available';
      GET DIAGNOSTICS _new_allocated = ROW_COUNT;
      _allocated := _allocated + _new_allocated;

      UPDATE public.product_entitlements
         SET status = CASE WHEN _allocated = _row.quantity THEN 'active' ELSE 'awaiting_code' END
       WHERE id = _ent_id
         AND status IS DISTINCT FROM CASE WHEN _allocated = _row.quantity THEN 'active' ELSE 'awaiting_code' END;
    END IF;
  END LOOP;

  RETURN _granted;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_product_entitlements_for_order(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_product_entitlements_for_order(uuid) TO service_role;

-- The same private predicate governs metadata listing and plaintext reveal.
-- Arguments are read by the SECURITY DEFINER callers from the bound rows.
CREATE OR REPLACE FUNCTION public._license_entitlement_authorized(
  p_ent_user uuid, p_email_hash text, p_order_user uuid, p_guest_email text,
  p_order_token uuid, p_expires_at timestamptz, p_caller uuid, p_guest_token text
) RETURNS boolean
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT (
    (p_caller IS NOT NULL AND p_ent_user = p_caller)
    OR (
      nullif(btrim(coalesce(p_guest_email, '')), '') IS NOT NULL
      AND p_email_hash = encode(sha256(convert_to(lower(btrim(p_guest_email)), 'UTF8')), 'hex')
      AND (p_ent_user IS NULL OR (p_order_user IS NOT NULL AND p_ent_user = p_order_user))
      AND nullif(btrim(coalesce(p_guest_token, '')), '') IS NOT NULL
      AND p_order_token IS NOT NULL AND p_order_token::text = btrim(p_guest_token)
      AND p_expires_at IS NOT NULL AND p_expires_at > now()
    )
  ) IS TRUE
$$;
REVOKE ALL ON FUNCTION public._license_entitlement_authorized(uuid,text,uuid,text,uuid,timestamptz,uuid,text)
  FROM PUBLIC, anon, authenticated, service_role;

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
  v_key text;
  v_codes text[];
  v_allocated integer;
BEGIN
  SELECT pe.id, pe.user_id, pe.order_id, pe.product_id, pe.status, pe.email_hash,
         coalesce(p.metadata->>'digital_type', '') AS digital_type,
         o.user_id AS order_user_id, o.status::text AS order_status, o.guest_email, o.guest_token, o.guest_expires_at,
         oi.quantity, pv.product_id AS item_product_id
    INTO v_ent
    FROM public.product_entitlements pe
    LEFT JOIN public.products p ON p.id = pe.product_id
    LEFT JOIN public.orders o ON o.id = pe.order_id
    LEFT JOIN public.order_items oi ON oi.id = pe.order_item_id AND oi.order_id = pe.order_id
    LEFT JOIN public.product_variants pv ON pv.id = oi.variant_id AND pv.product_id = pe.product_id
   WHERE pe.id = p_entitlement_id
   FOR SHARE OF pe;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'entitlement_not_found');
  END IF;

  IF v_ent.status = 'revoked' THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'entitlement_revoked');
  END IF;

  IF public._license_entitlement_authorized(
    v_ent.user_id, v_ent.email_hash, v_ent.order_user_id, v_ent.guest_email,
    v_ent.guest_token, v_ent.guest_expires_at, p_caller_user_id, p_guest_token
  ) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'forbidden');
  END IF;
  IF v_ent.order_status IS NULL OR v_ent.order_status NOT IN ('paid','packed','shipped','delivered') THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'license_not_paid');
  END IF;

  IF v_ent.digital_type IS DISTINCT FROM 'license_code' THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'license_type_unavailable');
  END IF;

  -- Never invent a purchased quantity for an orphaned or mismatched item.
  IF v_ent.quantity IS NULL OR v_ent.quantity <= 0 OR v_ent.item_product_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'license_quantity_unavailable');
  END IF;

  SELECT count(*)::integer INTO v_allocated
    FROM public.product_license_codes plc
   WHERE plc.entitlement_id = v_ent.id AND plc.status = 'assigned';

  IF v_allocated > v_ent.quantity OR EXISTS (
    SELECT 1 FROM public.product_license_codes plc
     WHERE plc.entitlement_id = v_ent.id AND plc.status = 'assigned'
       AND plc.product_id IS DISTINCT FROM v_ent.product_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'license_allocation_conflict');
  END IF;

  IF v_ent.status = 'awaiting_code' OR v_allocated < v_ent.quantity THEN
    RETURN jsonb_build_object(
      'ok', true, 'status', 'awaiting_code', 'license_code', NULL,
      'license_codes', '[]'::jsonb, 'required_count', v_ent.quantity, 'allocated_count', v_allocated
    );
  END IF;

  v_key := public._license_codes_encryption_key();
  SELECT array_agg(
           extensions.pgp_sym_decrypt(decode(plc.code_ciphertext, 'base64'), v_key)
           ORDER BY plc.assigned_at, plc.id
         )
    INTO v_codes
    FROM public.product_license_codes plc
   WHERE plc.entitlement_id = v_ent.id AND plc.status = 'assigned';

  RETURN jsonb_build_object(
    'ok', true, 'status', 'active', 'license_code', v_codes[1],
    'license_codes', to_jsonb(v_codes), 'required_count', v_ent.quantity, 'allocated_count', v_allocated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reveal_product_license_code(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reveal_product_license_code(uuid, uuid, text) TO service_role;

-- Receipt metadata only: authorization is repeated per entitlement using the
-- same private predicate as reveal. No cipher, key, email or hash is returned.
CREATE OR REPLACE FUNCTION public.list_order_license_items(
  p_order_id uuid, p_caller_user_id uuid DEFAULT NULL, p_guest_token text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_order RECORD;
  v_items jsonb;
BEGIN
  SELECT o.id, o.user_id, o.status::text AS status, o.guest_email,
         o.guest_token, o.guest_expires_at
    INTO v_order FROM public.orders o WHERE o.id = p_order_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'forbidden');
  END IF;

  -- This is only order proof; each result still has to pass the shared
  -- entitlement predicate below, including the persisted guest-origin hash.
  IF (
    (p_caller_user_id IS NOT NULL AND v_order.user_id = p_caller_user_id)
    OR (
      nullif(btrim(coalesce(v_order.guest_email, '')), '') IS NOT NULL
      AND nullif(btrim(coalesce(p_guest_token, '')), '') IS NOT NULL
      AND v_order.guest_token IS NOT NULL
      AND v_order.guest_token::text = btrim(p_guest_token)
      AND v_order.guest_expires_at IS NOT NULL AND v_order.guest_expires_at > now()
    )
  ) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'code_error', 'forbidden');
  END IF;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object('entitlement_id', pe.id, 'title', coalesce(oi.product_title, 'Digital product'), 'status', pe.status)
    ORDER BY pe.id
  ), '[]'::jsonb)
    INTO v_items
    FROM public.product_entitlements pe
    JOIN public.order_items oi ON oi.id = pe.order_item_id AND oi.order_id = pe.order_id
    JOIN public.product_variants pv ON pv.id = oi.variant_id AND pv.product_id = pe.product_id
    JOIN public.products p ON p.id = pe.product_id
   WHERE pe.order_id = v_order.id
     AND v_order.status IN ('paid','packed','shipped','delivered')
     AND pe.status IN ('active','awaiting_code')
     AND coalesce(p.metadata->>'digital_type', '') = 'license_code'
     AND public._license_entitlement_authorized(
       pe.user_id, pe.email_hash, v_order.user_id, v_order.guest_email,
       v_order.guest_token, v_order.guest_expires_at, p_caller_user_id, p_guest_token
     );

  RETURN jsonb_build_object('ok', true, 'items', v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.list_order_license_items(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_order_license_items(uuid, uuid, text) TO service_role;
