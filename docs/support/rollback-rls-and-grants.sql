-- Rollback for the RLS policy restore + Data API grant top-up.
--
-- This script is INTENDED FOR SUPPORT / ELEVATED DB ROLE USE ONLY.
-- Run only when post-migration verification fails and you need to
-- revert to the pre-migration state.
--
-- It is generated to mirror /tmp/policies.sql (forward) — keep them in
-- lockstep. Re-run scripts/db-blocked-migrations-report.mjs after
-- rolling back to confirm the database is back in the blocked state.
--
-- Order of operations:
--   1. DROP added policies
--   2. REVOKE added grants
--   3. (LAST RESORT, commented out) revert ownership

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Drop policies added by the restore migration.
--    The policy names below match those in public-schema.sql; expand this
--    block if /tmp/policies.sql was edited.
-- ---------------------------------------------------------------------------

-- Example pattern — repeat for every (policy_name, table) pair restored:
-- DROP POLICY IF EXISTS "Users can view their own profile"      ON public.profiles;
-- DROP POLICY IF EXISTS "Users can update their own profile"    ON public.profiles;
-- DROP POLICY IF EXISTS "Admins can read all profiles"          ON public.profiles;

-- The full list is auto-generated. To regenerate:
--   psql -Atq -c "select format('DROP POLICY IF EXISTS %I ON public.%I;', polname, c.relname)
--                  from pg_policy join pg_class c on c.oid = polrelid
--                  join pg_namespace n on n.oid = c.relnamespace
--                  where n.nspname = 'public' order by c.relname, polname;" \
--     > /tmp/rollback-policies.sql
-- then \i /tmp/rollback-policies.sql

-- ---------------------------------------------------------------------------
-- 2. Revoke Data API grants added alongside the restore.
-- ---------------------------------------------------------------------------

-- Mirror of the grants applied by the forward migration. Run only the
-- lines whose tables actually received grants in the forward run.
--
-- REVOKE SELECT, INSERT, UPDATE, DELETE ON public.<table> FROM authenticated;
-- REVOKE ALL                            ON public.<table> FROM service_role;
-- REVOKE SELECT                         ON public.<table> FROM anon;

-- ---------------------------------------------------------------------------
-- 3. (LAST RESORT) revert ownership.
--    Do NOT run unless explicitly required — this re-blocks every
--    subsequent migration and will require another superuser pass to undo.
-- ---------------------------------------------------------------------------

-- REASSIGN OWNED BY postgres TO sandbox_exec;

COMMIT;

-- After rollback, re-run:
--   npm run db:health-report
--   npm run db:blocked-report
-- and notify in #db-migrations Slack channel.
