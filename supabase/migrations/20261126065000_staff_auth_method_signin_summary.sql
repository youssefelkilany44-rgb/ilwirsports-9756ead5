-- Isolated forward-only staff diagnostic aggregate.
-- No client role receives execution or access to auth.identities.
-- Apply only with a target database preflight; no auth gate or provider setting changes.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '30s';
CREATE OR REPLACE FUNCTION public.staff_auth_method_signin_summary()
RETURNS TABLE (provider text, recent_identities bigint, last_sign_in_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT methods.provider, coalesce(observed.recent_identities, 0::bigint),
         observed.last_sign_in_at
  FROM (VALUES ('email'::text), ('google'::text), ('apple'::text)) AS methods(provider)
  LEFT JOIN (
    SELECT i.provider::text AS provider, count(*) AS recent_identities,
           max(i.last_sign_in_at) AS last_sign_in_at
    FROM auth.identities AS i
    WHERE i.provider IN ('email', 'google', 'apple')
      AND i.last_sign_in_at >= statement_timestamp() - interval '24 hours'
      AND i.last_sign_in_at <= statement_timestamp()
    GROUP BY i.provider
  ) AS observed ON observed.provider = methods.provider;
$$;
REVOKE ALL ON FUNCTION public.staff_auth_method_signin_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_auth_method_signin_summary() TO service_role;
COMMIT;
