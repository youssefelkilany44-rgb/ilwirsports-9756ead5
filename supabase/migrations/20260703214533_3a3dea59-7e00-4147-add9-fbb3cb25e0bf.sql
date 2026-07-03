-- EMERGENCY FIX: Data API GRANT gap
-- Project's public schema tables are missing GRANTs for authenticated / service_role.
-- Cause: schema relied on implicit defaults that don't exist in this Supabase project.
-- Effect: PostgREST + invoker-security RPCs (like create_session_with_host_participant)
--         hit "permission denied for table" / "row-level security policy" errors even
--         though RLS policies would otherwise permit the action.
--
-- Fix (narrow): grant SELECT/INSERT/UPDATE/DELETE to authenticated and ALL to service_role
-- on every existing base table in public. Skip anon (would need per-table review for
-- permissive-read policies). Also install default privileges so future tables inherit.

DO $$
DECLARE
    tbl record;
    has_priv boolean;
BEGIN
    FOR tbl IN
        SELECT c.relname AS table_name
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE c.relkind = 'r'
           AND n.nspname = 'public'
    LOOP
        SELECT EXISTS (
            SELECT 1 FROM information_schema.role_table_grants
             WHERE grantee = 'authenticated' AND table_schema = 'public' AND table_name = tbl.table_name
               AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
        ) INTO has_priv;
        IF NOT has_priv THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl.table_name);
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM information_schema.role_table_grants
             WHERE grantee = 'service_role' AND table_schema = 'public' AND table_name = tbl.table_name
               AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
        ) INTO has_priv;
        IF NOT has_priv THEN
            EXECUTE format('GRANT ALL ON public.%I TO service_role', tbl.table_name);
        END IF;
    END LOOP;
END;
$$;

-- Sequences (needed for tables using serial/identity default nextval())
DO $$
DECLARE
    seq record;
BEGIN
    FOR seq IN
        SELECT c.relname AS seq_name
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE c.relkind = 'S' AND n.nspname = 'public'
    LOOP
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.%I TO authenticated', seq.seq_name);
        EXECUTE format('GRANT ALL ON SEQUENCE public.%I TO service_role', seq.seq_name);
    END LOOP;
END;
$$;

-- Functions: ensure PostgREST-callable RPCs are executable by the roles that call them.
-- Only grants EXECUTE where currently missing; does NOT widen anon.
DO $$
DECLARE
    fn record;
BEGIN
    FOR fn IN
        SELECT p.oid, p.proname,
               pg_get_function_identity_arguments(p.oid) AS args
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.prokind = 'f'
    LOOP
        BEGIN
            EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO authenticated', fn.proname, fn.args);
            EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO service_role', fn.proname, fn.args);
        EXCEPTION WHEN OTHERS THEN
            -- ignore functions we can't grant on (e.g. owned by other roles)
            NULL;
        END;
    END LOOP;
END;
$$;

-- Default privileges: any NEW table/sequence/function created in public by postgres
-- automatically grants to authenticated + service_role from now on, so we never hit
-- this gap again.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT ALL ON TABLES TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT ALL ON SEQUENCES TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT EXECUTE ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT EXECUTE ON FUNCTIONS TO service_role;