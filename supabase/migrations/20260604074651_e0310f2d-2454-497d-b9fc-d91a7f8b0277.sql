
CREATE TABLE IF NOT EXISTS public.coverage_reports (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('daily','monthly','manual')),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('queued','running','completed','failed')),
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  totals JSONB NOT NULL DEFAULT '{}'::jsonb,
  report JSONB,
  error TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS coverage_reports_generated_at_idx ON public.coverage_reports (generated_at DESC);
GRANT SELECT ON public.coverage_reports TO authenticated;
GRANT ALL ON public.coverage_reports TO service_role;
ALTER TABLE public.coverage_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read coverage_reports" ON public.coverage_reports FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.venue_seeding_runs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  ecosystem TEXT,
  country TEXT,
  sport_slug TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed')),
  queued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  venues_added INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  report_id UUID REFERENCES public.coverage_reports(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS venue_seeding_runs_status_idx ON public.venue_seeding_runs (status, queued_at DESC);
GRANT SELECT ON public.venue_seeding_runs TO authenticated;
GRANT ALL ON public.venue_seeding_runs TO service_role;
ALTER TABLE public.venue_seeding_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read venue_seeding_runs" ON public.venue_seeding_runs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
