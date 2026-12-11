SET lock_timeout = '8s';
ALTER TABLE public.article_agent_runs DROP CONSTRAINT IF EXISTS article_agent_runs_kind_check;
ALTER TABLE public.article_agent_runs ADD CONSTRAINT article_agent_runs_kind_check
  CHECK (kind IN ('product','hub','review','hero','decline'));