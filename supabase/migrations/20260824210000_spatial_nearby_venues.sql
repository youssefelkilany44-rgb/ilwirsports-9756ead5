-- =============================================================================
-- 20260824210000 — Spatial nearby-venues discovery RPC
-- =============================================================================
-- get_nearby_venues_with_sessions(p_lat, p_lng, p_radius_km DEFAULT 25)
--
-- Returns ACTIVE venues inside a lat/lng bounding box (refined to exact
-- haversine distance) with their UPCOMING public sessions attached.
--
-- Performance design:
--   * The bounding box is an INDEX RANGE SCAN on venues(lat), venues(lng) —
--     no full-table scan, no PostGIS dependency.
--   * Exact haversine is computed only for box hits (cheap: a handful of
--     trig ops per candidate row).
--   * Sessions are aggregated in ONE grouped subquery against the partial
--     index idx_sessions_venue_id — no N+1.
--   * Inputs are sanitized: NULL/NaN coordinates → empty result; radius
--     clamped to [1, 200] km; hard LIMIT 60 venues / 8 sessions each.
--
-- Security: SECURITY DEFINER but read-only, search_path pinned, EXECUTE for
-- authenticated only. Returns no user PII — venue columns + session cards.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_nearby_venues_with_sessions(
  p_lat double precision,
  p_lng double precision,
  p_radius_km double precision DEFAULT 25
)
RETURNS TABLE (
  venue_id uuid,
  name text,
  slug text,
  address text,
  city text,
  lat double precision,
  lng double precision,
  indoor boolean,
  image_url text,
  popularity_score integer,
  distance_km double precision,
  upcoming_session_count bigint,
  next_session_at timestamptz,
  sessions jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH box AS (
    -- ~111.32 km per degree of latitude; longitude shrinks by cos(lat).
    SELECT v.*,
           (6371 * acos(
             LEAST(1.0, GREATEST(-1.0,
               sin(radians(p_lat)) * sin(radians(v.lat)) +
               cos(radians(p_lat)) * cos(radians(v.lat)) * cos(radians(v.lng - p_lng))
             ))
           )) AS dist_km
    FROM public.venues v
    WHERE v.is_active = true
      AND v.lat IS NOT NULL AND v.lng IS NOT NULL
      AND p_lat IS NOT NULL AND p_lng IS NOT NULL
      AND p_lat::text NOT IN ('NaN','Infinity','-Infinity')
      AND p_lng::text NOT IN ('NaN','Infinity','-Infinity')
      AND v.lat BETWEEN p_lat - (LEAST(GREATEST(COALESCE(p_radius_km,25),1),200) / 111.32)
                    AND p_lat + (LEAST(GREATEST(COALESCE(p_radius_km,25),1),200) / 111.32)
      AND v.lng BETWEEN p_lng - (LEAST(GREATEST(COALESCE(p_radius_km,25),1),200) / (111.32 * GREATEST(cos(radians(p_lat)), 0.01)))
                    AND p_lng + (LEAST(GREATEST(COALESCE(p_radius_km,25),1),200) / (111.32 * GREATEST(cos(radians(p_lat)), 0.01)))
  ),
  ranked AS (
    SELECT b.*,
           (6371 * acos(
             LEAST(1.0, GREATEST(-1.0,
               sin(radians(p_lat)) * sin(radians(b.lat)) +
               cos(radians(p_lat)) * cos(radians(b.lat)) * cos(radians(b.lng - p_lng))
             ))
           )) AS exact_km
    FROM box b
  )
  SELECT
    r.id,
    r.name,
    r.slug,
    r.address,
    r.city,
    r.lat,
    r.lng,
    r.indoor,
    r.image_url,
    r.popularity_score,
    round(r.exact_km::numeric, 2)::double precision AS distance_km,
    agg.session_count,
    agg.next_at,
    COALESCE(agg.payload, '[]'::jsonb) AS sessions
  FROM ranked r
  LEFT JOIN LATERAL (
    SELECT
      count(*) FILTER (WHERE s.status = 'scheduled') AS session_count,
      min(s.start_at) FILTER (WHERE s.status = 'scheduled') AS next_at,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', s.id,
            'title', s.title,
            'sport_id', s.sport_id,
            'start_at', s.start_at,
            'capacity', s.capacity,
            'fee_cents', s.fee_cents
          ) ORDER BY s.start_at ASC
        ) FILTER (WHERE s.status = 'scheduled'),
        '[]'::jsonb
      ) AS payload
    FROM (
      SELECT s.*
      FROM public.sessions s
      WHERE s.venue_id = r.id
        AND s.visibility = 'public'
        AND s.status = 'scheduled'
        AND s.start_at > now()
      ORDER BY s.start_at ASC
      LIMIT 8
    ) s
  ) agg ON true
  WHERE r.exact_km <= LEAST(GREATEST(COALESCE(p_radius_km,25),1),200)
  ORDER BY r.exact_km ASC
  LIMIT 60;
$$;

REVOKE ALL ON FUNCTION public.get_nearby_venues_with_sessions(double precision, double precision, double precision)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_nearby_venues_with_sessions(double precision, double precision, double precision)
  TO authenticated;

-- Bounding-box support indexes (lat/lng range scans).
CREATE INDEX IF NOT EXISTS idx_venues_lat ON public.venues(lat);
CREATE INDEX IF NOT EXISTS idx_venues_lng ON public.venues(lng);
