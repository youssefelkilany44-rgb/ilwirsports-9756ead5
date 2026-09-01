-- Owner-gated checks. Read-only unless noted. Paste each result back.
-- Nothing here prints a secret value.

-- ── 005/T032 — does has_role() do what US1/US2 assume? ───────────────────────
-- Report whether it is SECURITY DEFINER, what search_path it pins, and whether
-- it can be called by an unauthenticated caller.
SELECT p.proname,
       p.prosecdef                       AS is_security_definer,
       p.proconfig                       AS settings,
       pg_get_function_identity_arguments(p.oid) AS args
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE p.proname = 'has_role' AND n.nspname = 'public';

-- ── 005/T033 — who may EXECUTE has_role today? ──────────────────────────────
-- This is the input to the revoke-from-anon decision. Do not write the
-- migration until the result is read: revoking from a grantee that the app
-- depends on would fail closed across every RLS policy that calls it.
SELECT grantee, privilege_type
  FROM information_schema.routine_privileges
 WHERE routine_name = 'has_role' AND routine_schema = 'public'
 ORDER BY grantee;

-- ── 005/T034 — role distribution, to verify US1/US2 against real data ───────
SELECT role, count(*) AS n
  FROM public.user_roles
 GROUP BY role
 ORDER BY n DESC;

-- ── Migration evidence — what actually landed ───────────────────────────────
SELECT to_regclass('public.honours_ledger')            AS honours_ledger,
       to_regclass('public.session_co_hosts')          AS session_co_hosts,
       to_regclass('public.league_standings_snapshot') AS standings_snapshot,
       to_regclass('public.teams')                     AS teams,
       to_regclass('public.club_honours')              AS club_honours,
       to_regclass('public.club_verification_audit')   AS club_verification_audit;

-- Backfill landed? (expects a non-zero count if any flex_honours history exists)
SELECT count(*) AS honours_rows_backfilled
  FROM public.honours_ledger
 WHERE reason = 'flex_honours';

-- Guest checkout fix live? true = the ORDER_NOT_FOUND guard is GONE (good).
SELECT position('ORDER_NOT_FOUND' in prosrc) = 0 AS guest_fix_applied
  FROM pg_proc WHERE proname = 'reserve_order_stock';

-- ── Cron prerequisites — all three must be true BEFORE applying
--    20260904030300_season_close_cron.sql. The migration now refuses to run
--    otherwise, but check first so you are not surprised. ──────────────────────
SELECT
  EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')                    AS pg_cron_enabled,
  EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')                     AS pg_net_enabled,
  EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')        AS cron_secret_present;
  -- Presence only. Never select decrypted_secret itself.

-- After applying the cron migration, confirm the job exists:
--   SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'season-close-daily';
