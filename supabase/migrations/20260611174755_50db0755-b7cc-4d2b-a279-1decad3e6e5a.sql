
-- Monitoring view for FCM registration failures.
-- Aggregates client_errors rows where source = 'fcm-registration' into
-- 1h / 24h buckets, surfacing per-bucket counts and the top error codes
-- so admins can monitor retry storms and recurring failure patterns.
CREATE OR REPLACE VIEW public.fcm_registration_failure_metrics AS
SELECT
  date_trunc('hour', last_seen_at) AS bucket_hour,
  count(*) AS failure_count,
  sum(occurrences) AS total_occurrences,
  count(DISTINCT user_id) AS distinct_users,
  jsonb_object_agg(
    coalesce(context->>'errorCode', 'unknown'),
    1
  ) FILTER (WHERE context ? 'errorCode') AS error_code_breakdown,
  jsonb_object_agg(
    coalesce(context->>'platform', 'unknown'),
    1
  ) FILTER (WHERE context ? 'platform') AS platform_breakdown
FROM public.client_errors
WHERE source = 'fcm-registration'
  AND last_seen_at > now() - interval '7 days'
GROUP BY 1
ORDER BY 1 DESC;

GRANT SELECT ON public.fcm_registration_failure_metrics TO authenticated, service_role;

-- Alerting helper: returns true when failures in the last hour exceed the
-- threshold. Designed to be polled by an admin dashboard or cron alert.
CREATE OR REPLACE FUNCTION public.fcm_registration_alert(_threshold integer DEFAULT 50)
RETURNS TABLE(triggered boolean, failure_count bigint, top_code text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH recent AS (
    SELECT context->>'errorCode' AS code, occurrences
    FROM public.client_errors
    WHERE source = 'fcm-registration'
      AND last_seen_at > now() - interval '1 hour'
  ),
  agg AS (
    SELECT sum(occurrences)::bigint AS cnt FROM recent
  ),
  top AS (
    SELECT code FROM recent
    WHERE code IS NOT NULL
    GROUP BY code
    ORDER BY sum(occurrences) DESC
    LIMIT 1
  )
  SELECT
    coalesce((SELECT cnt FROM agg), 0) >= _threshold AS triggered,
    coalesce((SELECT cnt FROM agg), 0) AS failure_count,
    (SELECT code FROM top) AS top_code;
$$;

GRANT EXECUTE ON FUNCTION public.fcm_registration_alert(integer) TO authenticated, service_role;

-- Speed up the monitoring queries above.
CREATE INDEX IF NOT EXISTS client_errors_fcm_registration_idx
  ON public.client_errors (last_seen_at DESC)
  WHERE source = 'fcm-registration';
