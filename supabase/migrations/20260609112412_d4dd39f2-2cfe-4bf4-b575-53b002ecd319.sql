
CREATE TABLE IF NOT EXISTS public.gsc_snapshots (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  captured_for DATE NOT NULL UNIQUE,
  impressions BIGINT NOT NULL DEFAULT 0,
  clicks BIGINT NOT NULL DEFAULT 0,
  ctr DOUBLE PRECISION NOT NULL DEFAULT 0,
  position DOUBLE PRECISION NOT NULL DEFAULT 0,
  top_pages JSONB NOT NULL DEFAULT '[]'::jsonb,
  by_sport JSONB NOT NULL DEFAULT '{}'::jsonb,
  by_city JSONB NOT NULL DEFAULT '{}'::jsonb,
  source TEXT NOT NULL DEFAULT 'cron',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gsc_snapshots_captured_for_idx
  ON public.gsc_snapshots (captured_for DESC);

GRANT SELECT ON public.gsc_snapshots TO authenticated;
GRANT ALL ON public.gsc_snapshots TO service_role;

ALTER TABLE public.gsc_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read snapshots"
  ON public.gsc_snapshots
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
