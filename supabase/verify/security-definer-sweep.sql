-- ============================================================================
-- T041 / FR-033 — SECURITY DEFINER sweep (READ-ONLY).
--
-- OWNER RUNS THIS. No agent runs it against production (spec 007, FR-033).
-- Paste the output of each numbered block back into
-- specs/007-launch-readiness-programme/evidence/security-definer.md.
--
-- Read-only: SELECT statements only. No DDL, no DML, no SET, no role change.
-- It reports names, owners, search_path settings and grants. It prints no
-- row data and no secret values.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Inventory: every SECURITY DEFINER function outside the system schemas.
--    Columns: schema, function, owner, proconfig (search_path shows here),
--    and the roles holding EXECUTE.
-- ---------------------------------------------------------------------------
SELECT
  n.nspname                        AS schema_name,
  p.proname                        AS function_name,
  pg_get_userbyid(p.proowner)      AS owner_role,
  p.proconfig                      AS function_config,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
  has_function_privilege('public',        p.oid, 'EXECUTE') AS public_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prosecdef = true
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, p.proname;

-- ---------------------------------------------------------------------------
-- 2. EXPECTED STATE: zero rows.
--    A SECURITY DEFINER function without a pinned search_path can be hijacked
--    by a caller who controls the search path. Every row here is a defect.
-- ---------------------------------------------------------------------------
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  'missing search_path pin' AS violation
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prosecdef = true
  AND n.nspname = 'public'
  AND NOT EXISTS (
    SELECT 1
    FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) AS c
    WHERE c LIKE 'search_path=%'
  );

-- ---------------------------------------------------------------------------
-- 3. EXPECTED STATE: zero rows.
--    anon must never EXECUTE a SECURITY DEFINER function in public. Every row
--    here is an over-grant until the owner records a reason for it in
--    evidence/security-definer.md and this assertion is narrowed to a named
--    allowlist.
-- ---------------------------------------------------------------------------
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  'anon can execute a SECURITY DEFINER function' AS violation
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prosecdef = true
  AND n.nspname = 'public'
  AND has_function_privilege('anon', p.oid, 'EXECUTE');

-- ---------------------------------------------------------------------------
-- 4. EXPECTED STATE: zero rows.
--    PUBLIC (the implicit grant every role inherits) must not hold EXECUTE on a
--    SECURITY DEFINER function in public.
-- ---------------------------------------------------------------------------
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  'PUBLIC can execute a SECURITY DEFINER function' AS violation
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prosecdef = true
  AND n.nspname = 'public'
  AND has_function_privilege('public', p.oid, 'EXECUTE');

-- ---------------------------------------------------------------------------
-- 5. Interpreting errors when the owner runs this (map, do not guess):
--    42703 undefined_column   — a column this sweep names does not exist here
--    42P01 undefined_table    — a catalog or relation is missing in this project
--    22P02 invalid_text_repr  — a value could not be cast
--    42501 insufficient_privilege — the role running this lacks catalog access
--    Record the code and the message verbatim; do not infer a cause from it.
-- ---------------------------------------------------------------------------
