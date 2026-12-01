-- R165b: Orders Attribution JSONB + Single-RPC MCP Principal Helper (`get_mcp_principal`)
-- Forward-only migration. Zero TRUNCATE. Preserves all service_role-only RPC ACLs.

BEGIN;

-- 1. First-party ad attribution metadata on orders (utm_*, fbclid, ttclid, gclid, _fbp, _fbc, _ttp)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS attribution jsonb;

-- 2. Single-RPC MCP principal lookup (replaces 5 parallel PostgREST queries in principal.server.ts)
CREATE OR REPLACE FUNCTION public.get_mcp_principal(_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
DECLARE
  v_roles text[];
  v_is_host boolean;
BEGIN
  IF _user_id IS NULL THEN
    RETURN jsonb_build_object('roles', '[]'::jsonb, 'is_host', false);
  END IF;

  SELECT COALESCE(array_agg(DISTINCT role::text), ARRAY[]::text[])
  INTO v_roles
  FROM public.user_roles
  WHERE user_id = _user_id;

  SELECT EXISTS(
    SELECT 1 FROM public.sessions
    WHERE host_id = _user_id
    LIMIT 1
  ) INTO v_is_host;

  RETURN jsonb_build_object(
    'roles', to_jsonb(v_roles),
    'is_host', COALESCE(v_is_host, false)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_mcp_principal(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_mcp_principal(uuid) TO service_role;

COMMIT;
