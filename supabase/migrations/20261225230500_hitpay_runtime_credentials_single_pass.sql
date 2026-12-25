-- Reads the three hitpay vault secrets in one pass over vault.decrypted_secrets
-- instead of three separate lookups (same result, fewer vault decryptions on the
-- public payment methods hot path). Applied on ILWIR Sports SG 26 Dec 2026.
CREATE OR REPLACE FUNCTION public.hitpay_runtime_credentials(p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_key text;
  v_salt text;
  v_standby text;
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('sandbox', 'live') THEN
    RETURN NULL;
  END IF;
  SELECT max(d.decrypted_secret) FILTER (WHERE d.name = 'hitpay_' || p_mode || '_api_key'),
         max(d.decrypted_secret) FILTER (WHERE d.name = 'hitpay_' || p_mode || '_salt'),
         max(d.decrypted_secret) FILTER (WHERE d.name = 'hitpay_' || p_mode || '_standby_salt')
    INTO v_key, v_salt, v_standby
    FROM vault.decrypted_secrets d
   WHERE d.name IN ('hitpay_' || p_mode || '_api_key', 'hitpay_' || p_mode || '_salt', 'hitpay_' || p_mode || '_standby_salt');
  IF nullif(btrim(coalesce(v_key, '')), '') IS NULL OR nullif(btrim(coalesce(v_salt, '')), '') IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'api_key', v_key,
    'salt', v_salt,
    'standby_salt', nullif(btrim(coalesce(v_standby, '')), '')
  );
END;
$function$;
