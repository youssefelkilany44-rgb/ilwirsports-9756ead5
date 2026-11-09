-- Spec 036 R20 — atomic bounded editorial AI slots, planning memory and weekly report receipts.
-- Forward-only. Does not edit articles, sessions, profiles, payments or old ledger receipts.
SET lock_timeout = '8s';

ALTER TABLE public.article_agent_runs
  ADD COLUMN IF NOT EXISTS slot integer NOT NULL DEFAULT 1;
ALTER TABLE public.article_agent_runs
  DROP CONSTRAINT IF EXISTS article_agent_runs_daily_kind;
ALTER TABLE public.article_agent_runs
  DROP CONSTRAINT IF EXISTS article_agent_runs_daily_kind_slot;
ALTER TABLE public.article_agent_runs
  ADD CONSTRAINT article_agent_runs_slot_range CHECK (slot BETWEEN 1 AND 10),
  ADD CONSTRAINT article_agent_runs_daily_kind_slot UNIQUE (run_day,kind,slot);

CREATE TABLE IF NOT EXISTS public.article_agent_memory (
  topic_key text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('product','session','review','hub','research')),
  state text NOT NULL CHECK (state IN ('research','deferred','draft','published','withdrawn')),
  source_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_action text NOT NULL,
  last_reason text,
  canonical_url text,
  checked_at timestamptz NOT NULL DEFAULT now(),
  next_review_at timestamptz,
  CHECK (length(topic_key) BETWEEN 3 AND 220),
  CHECK (length(last_action) BETWEEN 1 AND 160)
);
CREATE INDEX IF NOT EXISTS article_agent_memory_state_review
  ON public.article_agent_memory(state,next_review_at,checked_at DESC);
ALTER TABLE public.article_agent_memory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_agent_memory FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.article_agent_memory TO service_role;
COMMENT ON TABLE public.article_agent_memory IS
  'Private source-backed editorial plan and decision memory. Never store emails, participant identity, QR codes, credentials or scraped private data.';

CREATE TABLE IF NOT EXISTS public.article_agent_weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL,
  recipient_hash text NOT NULL CHECK (length(recipient_hash) = 64),
  status text NOT NULL DEFAULT 'claimed'
    CHECK (status IN ('claimed','sent','suppressed','failed')),
  attempts smallint NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 3),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  detail text,
  UNIQUE (week_start, recipient_hash)
);
CREATE INDEX IF NOT EXISTS article_agent_weekly_reports_recent
  ON public.article_agent_weekly_reports(week_start DESC,status);
ALTER TABLE public.article_agent_weekly_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_agent_weekly_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.article_agent_weekly_reports TO service_role;
COMMENT ON TABLE public.article_agent_weekly_reports IS
  'Private weekly admin digest receipts; only irreversible recipient hashes and bounded non-sensitive status.';

-- Private, versioned source-copy archive for bounded autonomous corrections.
-- The owner delegated automatic editorial correction; the system must always
-- preserve the previous author-written draft so staff can compare or restore.
CREATE TABLE IF NOT EXISTS public.article_agent_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE RESTRICT,
  source_updated_at timestamptz NOT NULL,
  revision_reason text NOT NULL CHECK (revision_reason IN ('autonomous_source_rewrite','autonomous_fact_repair')),
  previous_content jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(article_id,source_updated_at)
);
CREATE INDEX IF NOT EXISTS article_agent_revisions_article_date
  ON public.article_agent_revisions(article_id,created_at DESC);
ALTER TABLE public.article_agent_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_agent_revisions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.article_agent_revisions TO service_role;
COMMENT ON TABLE public.article_agent_revisions IS
  'Private pre-edit snapshots for reversible, source-backed autonomous SEO copy fixes; no direct client or public access.';
