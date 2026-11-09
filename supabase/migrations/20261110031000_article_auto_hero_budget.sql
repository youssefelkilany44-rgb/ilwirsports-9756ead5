-- Spec036 R18: separate one-image-per-day AI budget. No existing job changed.
-- The existing authenticated article-autopilot hourly tick also repairs heroes.
SET lock_timeout = '8s';
DO $ddl$
BEGIN
  IF to_regclass('public.article_agent_runs') IS NULL THEN
    RAISE EXCEPTION 'Article autopilot private ledger must be installed first';
  END IF;
  ALTER TABLE public.article_agent_runs DROP CONSTRAINT IF EXISTS article_agent_runs_kind_check;
  ALTER TABLE public.article_agent_runs ADD CONSTRAINT article_agent_runs_kind_check
    CHECK (kind IN ('product','hub','review','hero'));
END
$ddl$;
