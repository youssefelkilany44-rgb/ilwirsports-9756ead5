CREATE OR REPLACE FUNCTION public.diagnostics_table_grants(table_names text[])
RETURNS TABLE(table_name text, grantee text, privilege_type text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT g.table_name::text, g.grantee::text, g.privilege_type::text
  FROM information_schema.role_table_grants g
  WHERE g.table_schema = 'public'
    AND g.table_name = ANY(table_names)
    AND g.grantee IN ('anon', 'authenticated', 'service_role');
$$;

REVOKE ALL ON FUNCTION public.diagnostics_table_grants(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.diagnostics_table_grants(text[]) TO authenticated, service_role;