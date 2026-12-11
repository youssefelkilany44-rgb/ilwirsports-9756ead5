-- ============================================================================
-- Mirror of drizzle/migrations/0011_article_agent_runs_allow_decline_kind.sql
-- (applied live by the platform 2026-12-11). Live verification:
--   select pg_get_constraintdef(oid) from pg_constraint
--   where conname = 'article_agent_runs_kind_check';
--   -> must list 'product','hub','review','hero','decline'.
-- Idempotent: re-running it on the live DB leaves the same constraint.
-- Slot range 1..10 and UNIQUE (run_day, kind, slot) are unchanged.
-- ============================================================================
set lock_timeout = '8s';
alter table public.article_agent_runs drop constraint if exists article_agent_runs_kind_check;
alter table public.article_agent_runs add constraint article_agent_runs_kind_check
  check (kind in ('product','hub','review','hero','decline'));
