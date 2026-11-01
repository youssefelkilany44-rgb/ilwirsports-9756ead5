-- Forward-only repair: keep QR verification, settings, history and audit in one transaction.
-- The application verifies image bytes before calling the service-only activation function.
SET lock_timeout = '8s';

-- Historical rows remain NULL when their confirmed name cannot be proven.
ALTER TABLE public.store_duitnow_qr_history ADD COLUMN IF NOT EXISTS account_name text;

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
DECLARE
  v_current_qr text;
  v_current_verified_at timestamptz;
  v_current_account_name text;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_whatsapp_number IS NOT NULL AND p_whatsapp_number !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'WHATSAPP_NUMBER_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT duitnow_qr_image_url, duitnow_qr_verified_at, duitnow_account_name
    INTO v_current_qr, v_current_verified_at, v_current_account_name
  FROM public.hitpay_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_SETTINGS_MISSING';
  END IF;
  IF p_duitnow_qr_image_url IS DISTINCT FROM v_current_qr THEN
    RAISE EXCEPTION 'DUITNOW_QR_USE_VERIFIED_STUDIO' USING ERRCODE = '22023';
  END IF;
  IF v_current_verified_at IS NOT NULL AND (
       NULLIF(btrim(p_duitnow_account_name), '') IS DISTINCT FROM NULLIF(btrim(v_current_account_name), '')
       OR NOT EXISTS (
         SELECT 1 FROM public.store_duitnow_qr_history q
         WHERE q.activated_at IS NOT NULL AND q.deactivated_at IS NULL
           AND NULLIF(btrim(q.account_name), '') IS NOT NULL
           AND NULLIF(btrim(q.account_name), '') IS NOT DISTINCT FROM NULLIF(btrim(v_current_account_name), '')
       )
     ) THEN
    RAISE EXCEPTION 'DUITNOW_QR_USE_VERIFIED_STUDIO' USING ERRCODE = '22023';
  END IF;

  UPDATE public.hitpay_settings
  SET whatsapp_number = NULLIF(btrim(p_whatsapp_number), ''),
      duitnow_account_name = NULLIF(btrim(p_duitnow_account_name), ''),
      duitnow_account_number = NULLIF(btrim(p_duitnow_account_number), ''),
      updated_at = now(), updated_by = p_actor
  WHERE id = 1;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'payment.whatsapp_duitnow_updated', 'hitpay_settings', '1',
          jsonb_build_object('updated', true));
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_update_whatsapp_duitnow(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_whatsapp_duitnow(uuid, text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_activate_store_duitnow_qr(
  p_actor uuid,
  p_url text,
  p_file_path text,
  p_merchant_name text,
  p_account_name text,
  p_verify_result jsonb,
  p_history_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_history_id uuid;
  v_account_name text;
  v_verified_hash text;
BEGIN
  IF p_actor IS NULL OR NOT (public.has_role(p_actor, 'admin'::public.app_role)
                          OR public.has_role(p_actor, 'super_admin'::public.app_role)) THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(btrim(p_url), '') IS NULL OR NULLIF(btrim(p_file_path), '') IS NULL
     OR p_verify_result IS NULL OR COALESCE(p_verify_result->>'emv_sha256', '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'DUITNOW_QR_INVALID' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.hitpay_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_SETTINGS_MISSING'; END IF;

  IF p_history_id IS NOT NULL THEN
    SELECT account_name, verify_result->>'emv_sha256' INTO v_account_name, v_verified_hash
    FROM public.store_duitnow_qr_history
    WHERE id = p_history_id AND image_path = p_file_path FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'DUITNOW_QR_HISTORY_MISSING'; END IF;
    IF NULLIF(btrim(v_account_name), '') IS NULL THEN RAISE EXCEPTION 'DUITNOW_QR_ACCOUNT_IDENTITY_MISSING'; END IF;
    IF p_account_name IS DISTINCT FROM v_account_name THEN RAISE EXCEPTION 'DUITNOW_QR_ACCOUNT_IDENTITY_MISMATCH'; END IF;
    IF v_verified_hash IS DISTINCT FROM p_verify_result->>'emv_sha256' THEN
      RAISE EXCEPTION 'DUITNOW_QR_HISTORY_CHANGED';
    END IF;
  ELSE
    v_account_name := NULLIF(btrim(p_account_name), '');
    IF v_account_name IS NULL THEN RAISE EXCEPTION 'DUITNOW_QR_ACCOUNT_IDENTITY_MISSING'; END IF;
  END IF;

  UPDATE public.store_duitnow_qr_history SET deactivated_at = v_now
    WHERE activated_at IS NOT NULL AND deactivated_at IS NULL;
  IF p_history_id IS NULL THEN
    INSERT INTO public.store_duitnow_qr_history
      (image_path, merchant_name, account_name, verify_result, uploaded_by, activated_at)
    VALUES (p_file_path, p_merchant_name, v_account_name, p_verify_result, p_actor, v_now)
    RETURNING id INTO v_history_id;
  ELSE
    UPDATE public.store_duitnow_qr_history
    SET merchant_name = p_merchant_name, verify_result = p_verify_result,
        activated_at = v_now, deactivated_at = NULL
    WHERE id = p_history_id
    RETURNING id INTO v_history_id;
  END IF;

  UPDATE public.hitpay_settings
  SET duitnow_qr_image_url = p_url,
      duitnow_account_name = v_account_name,
      duitnow_qr_verified_at = v_now, duitnow_qr_merchant_name = p_merchant_name,
      updated_at = v_now, updated_by = p_actor
  WHERE id = 1;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, CASE WHEN p_history_id IS NULL THEN 'payment.duitnow_qr_uploaded'
                        ELSE 'payment.duitnow_qr_restored' END,
          'hitpay_settings', v_history_id::text,
          jsonb_build_object('history_id', v_history_id, 'file_path', p_file_path, 'merchant_name', p_merchant_name));
  INSERT INTO public.store_audit_log (actor, action, entity, after)
  VALUES (p_actor, CASE WHEN p_history_id IS NULL THEN 'payment.duitnow_qr_uploaded'
                        ELSE 'payment.duitnow_qr_restored' END,
          'hitpay_settings', jsonb_build_object('history_id', v_history_id, 'verified_at', v_now));
  RETURN jsonb_build_object('ok', true, 'history_id', v_history_id, 'verified_at', v_now);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_activate_store_duitnow_qr(uuid, text, text, text, text, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_activate_store_duitnow_qr(uuid, text, text, text, text, jsonb, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_remove_store_duitnow_qr(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  IF p_actor IS NULL OR NOT (public.has_role(p_actor, 'admin'::public.app_role)
                          OR public.has_role(p_actor, 'super_admin'::public.app_role)) THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.hitpay_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_SETTINGS_MISSING'; END IF;

  UPDATE public.store_duitnow_qr_history SET deactivated_at = v_now
    WHERE activated_at IS NOT NULL AND deactivated_at IS NULL;
  UPDATE public.hitpay_settings
  SET duitnow_qr_image_url = NULL, duitnow_qr_verified_at = NULL,
      duitnow_qr_merchant_name = NULL, updated_at = v_now, updated_by = p_actor
  WHERE id = 1;
  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'payment.duitnow_qr_removed', 'hitpay_settings', '1', jsonb_build_object('removed_at', v_now));
  INSERT INTO public.store_audit_log (actor, action, entity, after)
  VALUES (p_actor, 'payment.duitnow_qr_removed', 'hitpay_settings', jsonb_build_object('removed_at', v_now));
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_remove_store_duitnow_qr(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_remove_store_duitnow_qr(uuid) TO service_role;
