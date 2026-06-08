
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule('ilwir-fcm-dispatch') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'ilwir-fcm-dispatch'
);

SELECT cron.schedule(
  'ilwir-fcm-dispatch',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://ilwirsports.lovable.app/api/public/push-dispatch',
    headers := '{"content-type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  );
  $$
);
