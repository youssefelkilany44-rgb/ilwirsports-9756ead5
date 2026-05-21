ALTER TABLE public.sessions
ADD COLUMN IF NOT EXISTS venue_type text NOT NULL DEFAULT 'outdoor'
CHECK (venue_type IN ('indoor','outdoor'));

CREATE INDEX IF NOT EXISTS sessions_venue_type_start_idx
ON public.sessions (venue_type, start_at)
WHERE venue_type = 'outdoor';