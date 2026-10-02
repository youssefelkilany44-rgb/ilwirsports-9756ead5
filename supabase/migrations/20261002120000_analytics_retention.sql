-- Analytics retention (owner request 2026-10-02: "delete old records").
-- analytics_events had ~124k rows / 70MB; client_errors ~1k rows.
--
-- Forward-only. Adds a created_at index (ascending, for range deletes), a
-- bounded-batch prune function callable only by service_role, and — when
-- pg_cron is installed — an idempotent nightly job (19:17 UTC = 03:17 MYT).
--
-- Columns verified against earlier migrations:
--   analytics_events.created_at timestamptz not null   (20260510200658)
--   client_errors.created_at    timestamptz not null   (20260511111204)
--   client_errors.last_seen_at  timestamptz not null   (20260511112014, aggregating upsert)
-- client_errors rows are deduped and bumped on recurrence, so recency is
-- last_seen_at: a long-lived error that is still occurring is never pruned.

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS analytics_events_created_at_idx
  ON public.analytics_events (created_at);

CREATE OR REPLACE FUNCTION public.prune_analytics_events(
  _keep_days int DEFAULT 90,
  _batch int DEFAULT 5000
)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _keep int := greatest(coalesce(_keep_days, 90), 7);   -- never prune the last week
  _lim int := least(greatest(coalesce(_batch, 5000), 1), 50000);
  _events int := 0;
  _errors int := 0;
BEGIN
  WITH doomed AS (
    SELECT id
    FROM public.analytics_events
    WHERE created_at < now() - make_interval(days => _keep)
    ORDER BY created_at
    LIMIT _lim
  )
  DELETE FROM public.analytics_events e
  USING doomed d
  WHERE e.id = d.id;
  GET DIAGNOSTICS _events = ROW_COUNT;

  WITH doomed AS (
    SELECT id
    FROM public.client_errors
    WHERE coalesce(last_seen_at, created_at) < now() - interval '30 days'
    ORDER BY coalesce(last_seen_at, created_at)
    LIMIT _lim
  )
  DELETE FROM public.client_errors c
  USING doomed d
  WHERE c.id = d.id;
  GET DIAGNOSTICS _errors = ROW_COUNT;

  RETURN _events + _errors;
END;
$$;

COMMENT ON FUNCTION public.prune_analytics_events(int, int) IS
  'Deletes at most _batch analytics_events older than _keep_days (min 7) and at most _batch client_errors not seen for 30 days. Returns rows deleted. service_role only.';

REVOKE ALL ON FUNCTION public.prune_analytics_events(int, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prune_analytics_events(int, int) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_analytics_events(int, int) TO service_role;

DO $$
DECLARE _jobid bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'prune-analytics-nightly';
    IF _jobid IS NOT NULL THEN
      PERFORM cron.unschedule(_jobid);
    END IF;
    PERFORM cron.schedule(
      'prune-analytics-nightly',
      '17 19 * * *',
      $c$select public.prune_analytics_events(90, 20000)$c$
    );
  END IF;
END $$;

COMMIT;
