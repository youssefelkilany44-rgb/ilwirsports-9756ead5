-- Admin-only aggregation function for permission-denied analytics over a
-- rolling window (default 7 days). Bucketed by (route, code, intent) with
-- counts and unique-user counts. SECURITY DEFINER so it can read across all
-- users; restricted to admins via has_role.

CREATE OR REPLACE FUNCTION public.permission_denied_breakdown(_days integer DEFAULT 7)
RETURNS TABLE (
  route text,
  code text,
  intent text,
  event_count bigint,
  unique_users bigint,
  last_seen timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(NULLIF(props->>'route', ''), path, 'unknown') AS route,
    COALESCE(props->>'code', 'UNKNOWN') AS code,
    COALESCE(props->>'intent', 'unknown') AS intent,
    COUNT(*)::bigint AS event_count,
    COUNT(DISTINCT user_id)::bigint AS unique_users,
    MAX(created_at) AS last_seen
  FROM public.analytics_events
  WHERE name = 'data_error.permission_denied'
    AND created_at >= now() - make_interval(days => GREATEST(_days, 1))
    AND public.has_role(auth.uid(), 'admin'::app_role)
  GROUP BY 1, 2, 3
  ORDER BY event_count DESC
  LIMIT 500;
$$;

REVOKE ALL ON FUNCTION public.permission_denied_breakdown(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.permission_denied_breakdown(integer) TO authenticated, service_role;