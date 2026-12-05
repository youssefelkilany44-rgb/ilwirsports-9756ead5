-- Article autopilot cadence + daily keyword harvest.
-- FORWARD ONLY, idempotent. Touches ONLY the jobs named below.
-- Cadence: ilwir-article-autopilot from hourly ('17 * * * *') to every 15 min.
-- New: ilwir-keyword-harvest daily at 19:00 UTC (03:00 MYT), insert-only, no AI.
-- Shipping this is dark: generation volume still depends on
-- ILWIR_AGENT_EDITORIAL_DAILY_LIMIT, and the autocomplete topic source on
-- ILWIR_AUTOCOMPLETE_TOPICS_ENABLED (both env, default off / unchanged).
SET lock_timeout = '8s';

DO $checks$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'pg_cron must be enabled before scheduling';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'pg_net must be enabled before scheduling';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
    RAISE EXCEPTION 'cron_secret must exist in Vault before scheduling';
  END IF;
END
$checks$;

DO $schedule$
DECLARE
  previous record;
BEGIN
  FOR previous IN SELECT jobid FROM cron.job WHERE jobname = 'ilwir-article-autopilot' LOOP
    PERFORM cron.unschedule(previous.jobid);
  END LOOP;
  PERFORM cron.schedule(
    'ilwir-article-autopilot',
    '*/15 * * * *',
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

  FOR previous IN SELECT jobid FROM cron.job WHERE jobname = 'ilwir-keyword-harvest' LOOP
    PERFORM cron.unschedule(previous.jobid);
  END LOOP;
  PERFORM cron.schedule(
    'ilwir-keyword-harvest',
    '0 19 * * *',
    $job$
    SELECT net.http_post(
      url := 'https://ilwirsports.app/api/public/hooks/keyword-harvest',
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'Authorization','Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')
      ),
      body := jsonb_build_object('source','pg_cron'),
      timeout_milliseconds := 60000
    ) AS request_id;
    $job$
  );
END
$schedule$;
