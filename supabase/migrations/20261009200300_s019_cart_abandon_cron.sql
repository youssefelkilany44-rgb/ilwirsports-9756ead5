-- Spec 019 / FR-019-11 / T302 — abandoned-cart recovery cron, in the repo (repo = live).
--
-- The job already runs live but was created by hand, so no migration carried it.
-- This file (re)registers it so a fresh database and production agree.
--
-- Endpoint : POST /api/public/hooks/cart-abandonment
--            (src/routes/api/public/hooks/cart-abandonment.ts; guarded by requireCronAuth,
--            which reads the same Vault secret through get_cron_secret()).
-- Cadence  : every 15 minutes. The route header says "Suggested pg_cron cadence: every 15
--            minutes". The route is claim-first, so each cart still gets at most one push
--            and one email EVER, however often this fires.
-- Secret   : none in this file. The bearer is read from Vault at run time, using the same
--            expression as 'ilwir-publish-scheduled-articles' in 20260614082759.
-- Host     : https://ilwirsports.app (canonical origin, same host as 20260904030300).
--
-- Idempotent. Any existing job whose command targets hooks/cart-abandonment is unscheduled
-- first. It is matched by command because the hand-made live job's name is not known to the
-- repo. Then 'ilwir-cart-abandonment' is scheduled. Re-running leaves exactly one job.
-- Forward-only. Grants nothing.
--
-- ROLLBACK: SELECT cron.unschedule('ilwir-cart-abandonment');
-- VERIFY:   SELECT jobname, schedule, active FROM cron.job
--            WHERE command LIKE '%hooks/cart-abandonment%';   -- exactly 1 row, '*/15 * * * *'

SET lock_timeout = '8s';

-- 1. Fail loudly rather than schedule a job that would 401 (or not exist) every 15 minutes
--    with nothing surfaced.
DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'pg_cron is not enabled; cannot schedule ilwir-cart-abandonment.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'pg_net is not enabled; net.http_post would not exist.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
    RAISE EXCEPTION
      'Vault secret cron_secret is missing. Refusing to schedule a job whose Authorization '
      'header would be an empty bearer and would 401 on every run.';
  END IF;
END
$guard$;

-- 2. Unschedule-if-exists: drop every job that already targets this hook, whatever it is named.
DO $$
DECLARE
  _job record;
BEGIN
  FOR _job IN
    SELECT jobid FROM cron.job WHERE command LIKE '%hooks/cart-abandonment%'
  LOOP
    PERFORM cron.unschedule(_job.jobid);
  END LOOP;
END
$$;

-- 3. Schedule it. The hook enforces its own Authorization: Bearer <cron_secret> check.
select cron.schedule(
  'ilwir-cart-abandonment',
  '*/15 * * * *',
  $cmd$
  select net.http_post(
    url := 'https://ilwirsports.app/api/public/hooks/cart-abandonment',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);
