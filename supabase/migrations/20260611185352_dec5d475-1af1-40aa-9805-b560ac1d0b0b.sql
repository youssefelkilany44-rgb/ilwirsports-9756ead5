-- Partial btree index for the rolling-window permission-denied aggregation.
-- The function filters by name = 'data_error.permission_denied' and
-- created_at >= now() - N days, then groups by props->>'route' / 'code' /
-- 'intent'. A partial index keeps it tiny (one event among hundreds) and
-- the INCLUDE columns let the planner serve aggregates index-only.
CREATE INDEX IF NOT EXISTS analytics_events_perm_denied_idx
  ON public.analytics_events (created_at DESC)
  INCLUDE (user_id, props)
  WHERE name = 'data_error.permission_denied';

-- Expression index on the (route, intent) bucket keys for fast GROUP BY.
CREATE INDEX IF NOT EXISTS analytics_events_perm_denied_bucket_idx
  ON public.analytics_events (
    (props->>'route'),
    (props->>'intent'),
    (props->>'code')
  )
  WHERE name = 'data_error.permission_denied';

ANALYZE public.analytics_events;