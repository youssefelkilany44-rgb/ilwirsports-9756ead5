
-- 1. Add venue_id FK to sessions (nullable; legacy rows may not match a venue)
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS venue_id uuid REFERENCES public.venues(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_venue_id ON public.sessions(venue_id);
CREATE INDEX IF NOT EXISTS idx_sessions_venue_sport ON public.sessions(venue_id, sport_id) WHERE venue_id IS NOT NULL;

-- 2. Unmatched-backfill log table
CREATE TABLE IF NOT EXISTS public.sessions_venue_backfill_unmatched (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  venue_name text,
  venue_address text,
  lat double precision,
  lng double precision,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.sessions_venue_backfill_unmatched TO authenticated;
GRANT ALL ON public.sessions_venue_backfill_unmatched TO service_role;

ALTER TABLE public.sessions_venue_backfill_unmatched ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view unmatched backfill log"
  ON public.sessions_venue_backfill_unmatched
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role));

-- 3. Backfill: exact name + address match (case-insensitive)
UPDATE public.sessions s
   SET venue_id = v.id
  FROM public.venues v
 WHERE s.venue_id IS NULL
   AND s.venue_name IS NOT NULL
   AND lower(trim(s.venue_name)) = lower(trim(v.name))
   AND (
     (s.venue_address IS NULL AND v.address IS NULL)
     OR lower(coalesce(s.venue_address,'')) = lower(coalesce(v.address,''))
   );

-- 4. Backfill: lat/lng proximity (~110m bounding box) for remaining
UPDATE public.sessions s
   SET venue_id = v.id
  FROM public.venues v
 WHERE s.venue_id IS NULL
   AND s.lat IS NOT NULL AND s.lng IS NOT NULL
   AND v.lat IS NOT NULL AND v.lng IS NOT NULL
   AND abs(s.lat - v.lat) < 0.001
   AND abs(s.lng - v.lng) < 0.001;

-- 5. Log unmatched rows for cleanup
INSERT INTO public.sessions_venue_backfill_unmatched (session_id, venue_name, venue_address, lat, lng, reason)
SELECT s.id, s.venue_name, s.venue_address, s.lat, s.lng,
       CASE
         WHEN s.venue_name IS NULL AND s.lat IS NULL THEN 'no_venue_info'
         WHEN s.lat IS NULL THEN 'no_coords'
         ELSE 'no_match'
       END
  FROM public.sessions s
 WHERE s.venue_id IS NULL
   AND NOT EXISTS (
     SELECT 1 FROM public.sessions_venue_backfill_unmatched u WHERE u.session_id = s.id
   );

-- 6. Activity counts helper — confirmed sessions + joined participants per venue
CREATE OR REPLACE FUNCTION public.get_venue_activity_counts(_venue_ids uuid[], _sport_id uuid DEFAULT NULL)
RETURNS TABLE(venue_id uuid, session_count bigint, booking_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.venue_id,
         count(DISTINCT s.id) AS session_count,
         count(sp.id) FILTER (WHERE sp.status IN ('joined'::participant_status,'attended'::participant_status)) AS booking_count
    FROM public.sessions s
    LEFT JOIN public.session_participants sp ON sp.session_id = s.id
   WHERE s.venue_id = ANY(_venue_ids)
     AND s.status <> 'cancelled'
     AND (_sport_id IS NULL OR s.sport_id = _sport_id)
   GROUP BY s.venue_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_venue_activity_counts(uuid[], uuid) TO authenticated, anon, service_role;
