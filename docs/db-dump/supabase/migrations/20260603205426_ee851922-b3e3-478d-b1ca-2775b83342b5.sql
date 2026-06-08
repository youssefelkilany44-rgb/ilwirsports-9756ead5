
-- 1) Extend the runs table for status + audit
ALTER TABLE public.venue_signals_runs
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'success',
  ADD COLUMN IF NOT EXISTS triggered_by TEXT NOT NULL DEFAULT 'cron',
  ADD COLUMN IF NOT EXISTS duration_ms INTEGER;

ALTER TABLE public.venue_signals_runs
  DROP CONSTRAINT IF EXISTS venue_signals_runs_status_check;
ALTER TABLE public.venue_signals_runs
  ADD CONSTRAINT venue_signals_runs_status_check
  CHECK (status IN ('success','failure','skipped','running'));

CREATE INDEX IF NOT EXISTS idx_venue_signals_runs_started
  ON public.venue_signals_runs(started_at DESC);

-- 2) Replace refresh function with advisory-lock throttling + status tracking
CREATE OR REPLACE FUNCTION public.refresh_venue_signals(_triggered_by text DEFAULT 'cron')
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _run_id uuid;
  _n integer := 0;
  _err text;
  _start timestamptz := clock_timestamp();
  _got_lock boolean;
BEGIN
  -- Transactional advisory lock: arbitrary key = hashtext('refresh_venue_signals')
  _got_lock := pg_try_advisory_xact_lock(hashtext('refresh_venue_signals'));

  IF NOT _got_lock THEN
    INSERT INTO public.venue_signals_runs
      (started_at, finished_at, rows_upserted, status, triggered_by, duration_ms, error)
    VALUES
      (now(), now(), 0, 'skipped', _triggered_by, 0,
       'Another refresh_venue_signals run already holds the advisory lock')
    RETURNING id INTO _run_id;
    RETURN 0;
  END IF;

  INSERT INTO public.venue_signals_runs (started_at, status, triggered_by)
    VALUES (now(), 'running', _triggered_by)
    RETURNING id INTO _run_id;

  BEGIN
    WITH fav AS (
      SELECT venue_id, COUNT(*)::int AS favorites_count
      FROM public.user_favorite_venues
      GROUP BY venue_id
    ),
    sess AS (
      SELECT venue_id,
             COUNT(*)::int AS sessions_count,
             COUNT(*) FILTER (WHERE start_at >= now() - interval '30 days')::int AS sessions_30d,
             COUNT(*) FILTER (WHERE start_at >= now() - interval '7 days')::int  AS sessions_7d
      FROM public.sessions
      WHERE venue_id IS NOT NULL AND status <> 'cancelled'
      GROUP BY venue_id
    ),
    base AS (
      SELECT v.id AS venue_id,
             COALESCE(f.favorites_count, 0) AS favorites_count,
             COALESCE(s.sessions_count, 0)  AS sessions_count,
             COALESCE(s.sessions_30d, 0)    AS sessions_30d,
             COALESCE(s.sessions_7d, 0)     AS sessions_7d
      FROM public.venues v
      LEFT JOIN fav  f ON f.venue_id = v.id
      LEFT JOIN sess s ON s.venue_id = v.id
    ),
    scored AS (
      SELECT venue_id, favorites_count, sessions_count, sessions_30d,
             (sessions_7d * 3.0 + sessions_30d * 1.0 + favorites_count * 0.5) AS trending_score,
             (sessions_count * 1.0 + favorites_count * 2.0) AS popular_score
      FROM base
    ),
    up AS (
      INSERT INTO public.venue_signals AS vs (
        venue_id, favorites_count, sessions_count, sessions_30d,
        trending_score, popular_score, updated_at
      )
      SELECT venue_id, favorites_count, sessions_count, sessions_30d,
             trending_score, popular_score, now()
      FROM scored
      ON CONFLICT (venue_id) DO UPDATE SET
        favorites_count = EXCLUDED.favorites_count,
        sessions_count  = EXCLUDED.sessions_count,
        sessions_30d    = EXCLUDED.sessions_30d,
        trending_score  = EXCLUDED.trending_score,
        popular_score   = EXCLUDED.popular_score,
        updated_at      = now()
      RETURNING 1
    )
    SELECT count(*) INTO _n FROM up;

    UPDATE public.venue_signals_runs
      SET finished_at = now(),
          rows_upserted = _n,
          status = 'success',
          duration_ms = (extract(epoch FROM (clock_timestamp() - _start)) * 1000)::int
      WHERE id = _run_id;

    RETURN _n;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS _err = MESSAGE_TEXT;
    UPDATE public.venue_signals_runs
      SET finished_at = now(),
          error = _err,
          status = 'failure',
          duration_ms = (extract(epoch FROM (clock_timestamp() - _start)) * 1000)::int
      WHERE id = _run_id;
    RAISE;
  END;
END;
$$;

-- Keep zero-arg overload for existing cron job
CREATE OR REPLACE FUNCTION public.refresh_venue_signals()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$ SELECT public.refresh_venue_signals('cron'); $$;

-- 3) Alert trigger: insert into admin_email_alerts on failure
CREATE OR REPLACE FUNCTION public.venue_signals_run_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'failure' AND (OLD.status IS DISTINCT FROM 'failure') THEN
    INSERT INTO public.admin_email_alerts
      (alert_type, severity, message, failure_count, window_minutes, sample)
    VALUES
      ('venue_signals_failure',
       'critical',
       'venue_signals refresh failed: ' || COALESCE(NEW.error, 'unknown error'),
       1,
       60,
       jsonb_build_object(
         'run_id', NEW.id,
         'started_at', NEW.started_at,
         'finished_at', NEW.finished_at,
         'triggered_by', NEW.triggered_by,
         'error', NEW.error
       ));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_venue_signals_run_alert ON public.venue_signals_runs;
CREATE TRIGGER trg_venue_signals_run_alert
  AFTER UPDATE ON public.venue_signals_runs
  FOR EACH ROW
  EXECUTE FUNCTION public.venue_signals_run_alert();
