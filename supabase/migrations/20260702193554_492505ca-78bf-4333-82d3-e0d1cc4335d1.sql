-- Daily prune of client_error_occurrences (60-day retention).
-- Idempotent: unschedule any prior copy of this named job first.
DO $$
DECLARE _jobid bigint;
BEGIN
  SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'prune-client-error-occurrences-daily';
  IF _jobid IS NOT NULL THEN PERFORM cron.unschedule(_jobid); END IF;
END $$;

SELECT cron.schedule(
  'prune-client-error-occurrences-daily',
  '17 3 * * *',
  $$ SELECT public.prune_client_error_occurrences(); $$
);