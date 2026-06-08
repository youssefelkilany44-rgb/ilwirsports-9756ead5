ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false;

-- Backfill: curated seed venues are verified; top-popularity seeds are featured.
UPDATE public.venues SET verified = true WHERE source = 'seed' AND verified = false;
UPDATE public.venues SET featured = true WHERE source = 'seed' AND popularity_score >= 90 AND featured = false;

CREATE INDEX IF NOT EXISTS idx_venues_featured ON public.venues (featured) WHERE featured = true;
CREATE INDEX IF NOT EXISTS idx_venues_verified ON public.venues (verified) WHERE verified = true;