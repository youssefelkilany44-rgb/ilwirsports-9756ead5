-- Spec036 R16: unattended, budgeted article agent.
-- FORWARD ONLY: do not apply without reviewing installed cron roles/locks.
-- Does not alter historical reviews, payments or existing article statuses.
SET lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.article_agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_day date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('product','hub','review')),
  status text NOT NULL DEFAULT 'claimed'
    CHECK (status IN ('claimed','completed','skipped','failed')),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  detail text,
  CONSTRAINT article_agent_runs_daily_kind UNIQUE (run_day,kind)
);

ALTER TABLE public.article_agent_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.article_agent_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.article_agent_runs TO service_role;

COMMENT ON TABLE public.article_agent_runs IS
  'Private, service-role-only spending ledger. One AI generation claim per MY day/kind; failed claims retry on a later day.';

DO $checks$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'pg_cron must be enabled before article autopilot scheduling';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'pg_net must be enabled before article autopilot scheduling';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
    RAISE EXCEPTION 'cron_secret must exist in Vault before article autopilot scheduling';
  END IF;
END
$checks$;

-- The previous job with THIS name is replaced atomically, leaving other
-- publishing, session, GSC and payment cron registrations untouched.
DO $schedule$
DECLARE
  previous record;
BEGIN
  FOR previous IN
    SELECT jobid FROM cron.job WHERE jobname = 'ilwir-article-autopilot'
  LOOP
    PERFORM cron.unschedule(previous.jobid);
  END LOOP;
  PERFORM cron.schedule(
    'ilwir-article-autopilot',
    '17 * * * *',
    $job$
    SELECT net.http_post(
      url := 'https://ilwirsports.app/api/public/hooks/article-autopilot',
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'Authorization','Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')
      ),
      body := jsonb_build_object('source','pg_cron'),
      timeout_milliseconds := 90000
    ) AS request_id;
    $job$
  );
END
$schedule$;
