-- Club page "Club history & honours" shows "Couldn't load this section" for every viewer.
-- ROOT CAUSE (LIVE_DB_PROVEN 2026-10-28, read-only via Lovable query_database):
--   public.club_honours exists with RLS enabled and one SELECT policy "Public read club honours" USING (true),
--   but the table has NO table privileges for anon, authenticated or service_role (only postgres, sandbox_exec).
--   Migration 20260904030700_club_honours.sql created the policy and REVOKEd writes but never GRANTed SELECT,
--   so getClubDetail's read (src/lib/clubs.functions.ts) fails with "permission denied" -> section state failed.
-- FIX: grant read only. Writes stay system/staff-only (service_role), exactly as the original design states.
-- Forward-only, idempotent. No data change.
-- VERIFY:
--   select string_agg(grantee||':'||privilege_type, ',' order by grantee)
--   from information_schema.role_table_grants
--   where table_schema='public' and table_name='club_honours' and grantee in ('anon','authenticated','service_role');
--   -> anon:SELECT, authenticated:SELECT, service_role:(ALL)
SET lock_timeout = '8s';
GRANT SELECT ON TABLE public.club_honours TO anon, authenticated;
GRANT ALL ON TABLE public.club_honours TO service_role;
