-- Product page prewarm: keep the origin SSR render of the campaign product
-- page warm so link-preview crawlers (WhatsApp) and first-time buyers get a
-- fast first byte instead of a cold-start render (observed 1.8-8.2s TTFB).
--
-- Shape: pg_cron + pg_net GET the bare public URL every 3 minutes and discard
-- the response. No app code, no hook route, no cron_secret: the page is
-- public, the fetch carries no cookies, and a warm render is shared
-- infrastructure, not per-user state.
--
-- Apply via the Lovable SQL editor (standing rule). Merging alone does NOT
-- schedule the job. Rollback: SELECT cron.unschedule('ilwir-product-prewarm');
SET lock_timeout = '8s';

DO $checks$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'pg_cron must be enabled before product prewarm scheduling';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'pg_net must be enabled before product prewarm scheduling';
  END IF;
END
$checks$;

-- Replace only the job with THIS name, leaving other cron registrations
-- (publishing, sessions, GSC, payments, autopilot) untouched.
DO $schedule$
DECLARE
  previous record;
BEGIN
  FOR previous IN
    SELECT jobid FROM cron.job WHERE jobname = 'ilwir-product-prewarm'
  LOOP
    PERFORM cron.unschedule(previous.jobid);
  END LOOP;
  PERFORM cron.schedule(
    'ilwir-product-prewarm',
    '*/3 * * * *',
    $job$
    SELECT net.http_get(
      url := 'https://ilwirsports.app/product/25-quranic-duas-for-kids-easy-to-master',
      headers := jsonb_build_object('User-Agent','ilwir-prewarm/1.0'),
      timeout_milliseconds := 20000
    );
    $job$
  );
END
$schedule$;
