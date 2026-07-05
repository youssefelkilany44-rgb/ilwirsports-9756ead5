
-- Ensure required extensions
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Idempotent: unschedule any previous instance so re-runs don't stack duplicates.
DO $$ BEGIN
  PERFORM cron.unschedule('sweep-pending-orders');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- Every 10 minutes, ping the sweep hook. The hook enforces its own
-- Authorization: Bearer <cron_secret> check via requireCronAuth.
SELECT cron.schedule(
  'sweep-pending-orders',
  '*/10 * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/sweep-pending-orders',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')
    ),
    body := '{}'::jsonb
  );
  $cron$
);
