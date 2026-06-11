CREATE OR REPLACE FUNCTION public.audit_zero_policy_tables()
RETURNS TABLE(relname text, policy_count int, rls_enabled boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.relname::text,
         COUNT(p.policyname)::int AS policy_count,
         c.relrowsecurity AS rls_enabled
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
  WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND c.relrowsecurity
  GROUP BY c.relname, c.relrowsecurity
  ORDER BY c.relname;
$$;

REVOKE EXECUTE ON FUNCTION public.audit_zero_policy_tables() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.audit_zero_policy_tables() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audit_zero_policy_tables() TO service_role;