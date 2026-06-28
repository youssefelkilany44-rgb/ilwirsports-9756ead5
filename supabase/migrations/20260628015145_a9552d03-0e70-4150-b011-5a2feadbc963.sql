
-- Repoint ilwir-fcm-dispatch cron from legacy origin to the canonical live origin
-- used by every other cron job in this project.
DO $$
DECLARE
  v_jobid bigint;
BEGIN
  SELECT jobid INTO v_jobid FROM cron.job WHERE jobname = 'ilwir-fcm-dispatch';
  IF v_jobid IS NOT NULL THEN
    PERFORM cron.unschedule(v_jobid);
  END IF;
END $$;

SELECT cron.schedule(
  'ilwir-fcm-dispatch',
  '* * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/push-dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  );
  $cron$
);
