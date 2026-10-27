-- Mirror of drizzle/migrations/0001_session_lineup_service_role_grants.sql (Lovable bot commit ea81ce26d,
-- "Fixed lineup read access"). DRIZZLE MIRROR LAW (AGENTS.md 2026-10-22): the platform already applied the
-- drizzle file live; this mirror keeps supabase/migrations complete. Idempotent: GRANT is a no-op when held.
-- VERIFY (read-only, run 2026-10-28 via Lovable query_database):
--   select string_agg(grantee||':'||privilege_type, ',') from information_schema.role_table_grants
--   where table_schema='public' and table_name in ('session_lineup_settings','session_lineup_spots')
--     and grantee='service_role';
--   -> service_role holds INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER (already live).
SET lock_timeout = '8s';
GRANT ALL ON TABLE public.session_lineup_settings, public.session_lineup_spots TO service_role;
