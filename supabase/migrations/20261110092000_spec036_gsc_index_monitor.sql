-- Spec 036 R25 — durable Search Console URL Inspection evidence for eligible public blog URLs.
-- Forward-only: read-only Google checks; no automatic forced indexing or CMS publication.
SET lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.seo_index_inspections (
  url text PRIMARY KEY CHECK (url ~ '^https://ilwirsports[.]app/blog(?:/|$)' AND length(url) <= 450),
  verdict text NOT NULL CHECK (verdict IN ('PASS','NEUTRAL','FAIL','UNKNOWN')),
  coverage_state text,
  robots_txt_state text,
  user_canonical text,
  google_canonical text,
  last_crawl_time timestamptz,
  inspected_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'gsc_url_inspection'
    CHECK (source = 'gsc_url_inspection'),
  CHECK (coverage_state IS NULL OR length(coverage_state) <= 240),
  CHECK (robots_txt_state IS NULL OR length(robots_txt_state) <= 160)
);
CREATE INDEX IF NOT EXISTS seo_index_inspections_verdict_checked
  ON public.seo_index_inspections(verdict, inspected_at DESC);
ALTER TABLE public.seo_index_inspections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seo_index_inspections FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.seo_index_inspections TO service_role;
COMMENT ON TABLE public.seo_index_inspections IS
  'Private, dated Google URL Inspection observations. PASS is a reported inspection verdict, not an indexing guarantee. Provider errors do not overwrite previous observations.';

-- Ensure the existing scheduler and service secret are operational before creating a new job.
DO $checks$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'pg_cron and pg_net required for GSC URL monitoring';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
    RAISE EXCEPTION 'cron_secret required for GSC URL monitoring';
  END IF;
END
$checks$;

DO $schedule$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ilwir-gsc-index-monitor') THEN
    PERFORM cron.schedule(
      'ilwir-gsc-index-monitor',
      '35 4 * * *',
      $job$
      SELECT net.http_post(
        url := 'https://ilwirsports.app/api/public/hooks/gsc-index-monitor',
        headers := jsonb_build_object(
          'Content-Type','application/json',
          'Authorization','Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')
        ),
        body := jsonb_build_object('source','pg_cron'),
        timeout_milliseconds := 90000
      ) AS request_id;
      $job$
    );
  END IF;
END
$schedule$;
