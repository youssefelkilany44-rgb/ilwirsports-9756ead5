-- DM security regression tests.
-- Run with: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/security/dm-rls-regression.sql
-- Each DO block raises an exception when an invariant is violated.

\set ON_ERROR_STOP on

-- ============================================================================
-- 1. RLS must be ENABLED on every DM-related table.
-- ============================================================================
DO $$
DECLARE
  t text;
  bad text[] := '{}';
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'dm_messages','dm_threads','dm_reads','dm_message_reactions',
    'session_dm_messages','session_dm_reads'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_tables
      WHERE schemaname = 'public' AND tablename = t AND rowsecurity = true
    ) THEN
      bad := array_append(bad, t);
    END IF;
  END LOOP;
  IF array_length(bad, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'RLS disabled on tables: %', bad;
  END IF;
END$$;

-- ============================================================================
-- 2. dm_reads must have explicit policies for SELECT + INSERT/UPDATE.
-- ============================================================================
DO $$
DECLARE
  needed text[] := ARRAY['SELECT','INSERT','UPDATE'];
  cmd text;
BEGIN
  FOREACH cmd IN ARRAY needed LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'dm_reads'
        AND (cmd = ANY(string_to_array(replace(pg_policies.cmd,'ALL','SELECT,INSERT,UPDATE,DELETE'),',')))
    ) THEN
      RAISE EXCEPTION 'dm_reads is missing an RLS policy for %', cmd;
    END IF;
  END LOOP;
END$$;

-- ============================================================================
-- 3. anon must NOT have EXECUTE on any SECURITY DEFINER public function.
--    (authenticated may keep EXECUTE only where the function is intentionally exposed.)
-- ============================================================================
DO $$
DECLARE
  leaked text[];
BEGIN
  SELECT array_agg(p.proname)
    INTO leaked
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.prosecdef = true
     AND has_function_privilege('anon', p.oid, 'EXECUTE');
  IF leaked IS NOT NULL THEN
    RAISE EXCEPTION 'SECURITY DEFINER functions still EXECUTE-able by anon: %', leaked;
  END IF;
END$$;

-- ============================================================================
-- 4. realtime.messages must have at least one RLS policy (channel auth gate).
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'realtime' AND tablename = 'messages'
  ) THEN
    RAISE EXCEPTION 'realtime.messages has no RLS policies — realtime channel auth can be bypassed';
  END IF;
END$$;

SELECT 'dm-rls-regression: OK' AS result;
