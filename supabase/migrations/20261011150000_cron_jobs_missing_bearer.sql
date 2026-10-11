-- =========================================================================
-- Phase D v5 finding (2026-10-11): four pg_cron jobs POST to hooks that
-- require the cron bearer (requireCronAuth), but their commands send NO
-- Authorization header. Every run gets 401 and does nothing:
--   flex-auto-confirm-results   */15 * * * *  -> /hooks/flex-auto-confirm
--   membership-reminders-daily  0 9 * * *     -> /hooks/membership-reminders
--   organizer-payouts-weekly    0 2 * * 0     -> /hooks/payout-cron {weekly}
--   organizer-payouts-monthly   0 2 1 * *     -> /hooks/payout-cron {monthly}
-- Measured live: net._http_response showed 401 "Unauthorized" every 15 min.
--
-- Re-register each job under the SAME name, schedule, URL and body, reading
-- the bearer from Vault at run time (same pattern as 20261009200300).
-- Secret: none in this file. Fails closed when the Vault secret is missing.
--
-- OWNER DECISION before applying: this turns ON behaviour that has never run
-- in production (Flex results auto-confirm, membership renewal reminders to
-- real members, organizer payout enqueueing). Apply only with explicit OK.
-- =========================================================================

SET lock_timeout = '8s';

DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'pg_cron is not enabled.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'pg_net is not enabled; net.http_post would not exist.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
    RAISE EXCEPTION
      'Vault secret cron_secret is missing. Refusing to schedule jobs whose Authorization '
      'header would be an empty bearer and would 401 on every run.';
  END IF;
END
$guard$;

DO $$
DECLARE
  _j record;
  _job record;
BEGIN
  FOR _j IN
    SELECT * FROM (VALUES
      ('flex-auto-confirm-results',  '*/15 * * * *', 'flex-auto-confirm',    '{}'),
      ('membership-reminders-daily', '0 9 * * *',    'membership-reminders', '{}'),
      ('organizer-payouts-weekly',   '0 2 * * 0',    'payout-cron',          '{"cadence":"weekly"}'),
      ('organizer-payouts-monthly',  '0 2 1 * *',    'payout-cron',          '{"cadence":"monthly"}')
    ) AS v(jobname, schedule, hook, body)
  LOOP
    FOR _job IN SELECT jobid FROM cron.job WHERE jobname = _j.jobname LOOP
      PERFORM cron.unschedule(_job.jobid);
    END LOOP;

    PERFORM cron.schedule(
      _j.jobname,
      _j.schedule,
      format(
        $cmd$
        select net.http_post(
          url := %L,
          headers := jsonb_build_object(
            'Content-Type','application/json',
            'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
          ),
          body := %L::jsonb
        ) as request_id;
        $cmd$,
        'https://ilwirsports.app/api/public/hooks/' || _j.hook,
        _j.body
      )
    );
  END LOOP;
END
$$;
