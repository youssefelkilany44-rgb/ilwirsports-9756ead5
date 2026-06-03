DROP FUNCTION IF EXISTS public.get_venue_activity_counts(uuid[], uuid);

CREATE OR REPLACE FUNCTION public.get_venue_activity_counts(_venue_ids uuid[], _sport_id uuid DEFAULT NULL::uuid)
RETURNS TABLE(
  venue_id uuid,
  session_count bigint,
  booking_count bigint,
  attendance_count bigint,
  favorite_count bigint,
  recent_session_count bigint,
  repeat_host_count bigint
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH s AS (
    SELECT id, venue_id, host_id, start_at
      FROM public.sessions
     WHERE venue_id = ANY(_venue_ids)
       AND status <> 'cancelled'
       AND (_sport_id IS NULL OR sport_id = _sport_id)
  ),
  sess AS (
    SELECT s.venue_id,
           count(DISTINCT s.id) AS session_count,
           count(DISTINCT s.id) FILTER (WHERE s.start_at > now() - interval '7 days') AS recent_session_count
    FROM s
    GROUP BY s.venue_id
  ),
  parts AS (
    SELECT s.venue_id,
           count(sp.id) FILTER (WHERE sp.status IN ('joined','attended')) AS booking_count,
           count(sp.id) FILTER (WHERE sp.status = 'attended') AS attendance_count
    FROM s
    LEFT JOIN public.session_participants sp ON sp.session_id = s.id
    GROUP BY s.venue_id
  ),
  hosts AS (
    SELECT venue_id,
           count(*) FILTER (WHERE n > 1) AS repeat_host_count
    FROM (
      SELECT venue_id, host_id, count(*) AS n
      FROM s
      GROUP BY venue_id, host_id
    ) h
    GROUP BY venue_id
  ),
  favs AS (
    SELECT venue_id, count(*) AS favorite_count
      FROM public.user_favorite_venues
     WHERE venue_id = ANY(_venue_ids)
     GROUP BY venue_id
  )
  SELECT v.id AS venue_id,
         COALESCE(sess.session_count, 0)         AS session_count,
         COALESCE(parts.booking_count, 0)        AS booking_count,
         COALESCE(parts.attendance_count, 0)     AS attendance_count,
         COALESCE(favs.favorite_count, 0)        AS favorite_count,
         COALESCE(sess.recent_session_count, 0)  AS recent_session_count,
         COALESCE(hosts.repeat_host_count, 0)    AS repeat_host_count
    FROM unnest(_venue_ids) AS v(id)
    LEFT JOIN sess  ON sess.venue_id  = v.id
    LEFT JOIN parts ON parts.venue_id = v.id
    LEFT JOIN hosts ON hosts.venue_id = v.id
    LEFT JOIN favs  ON favs.venue_id  = v.id;
$$;

CREATE INDEX IF NOT EXISTS idx_sessions_venue_start_active
  ON public.sessions (venue_id, start_at)
  WHERE status <> 'cancelled' AND venue_id IS NOT NULL;