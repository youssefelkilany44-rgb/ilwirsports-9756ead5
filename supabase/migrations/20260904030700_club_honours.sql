-- Migration N9: Club Honours Ledger
-- Tasks: 004/T124
-- PURPOSE:  System/staff-only club honours ledger (N9).
-- SCHEMA NOTE: the seasons table is public.league_seasons (created in
--   20260617211958). An earlier revision of this file referenced a bare
--   public.seasons, which does not exist and would have failed with 42P01.
-- ROLLBACK: DROP TABLE IF EXISTS public.club_honours;
-- VERIFY:   SELECT to_regclass('public.club_honours');

CREATE TABLE IF NOT EXISTS public.club_honours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  ref_type TEXT NOT NULL,
  ref_id UUID NULL,
  season_id UUID NULL REFERENCES public.league_seasons(id) ON DELETE SET NULL,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_club_honours_club ON public.club_honours (club_id, awarded_at DESC);

ALTER TABLE public.club_honours ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read club honours" ON public.club_honours;
CREATE POLICY "Public read club honours"
  ON public.club_honours FOR SELECT
  USING (true);

REVOKE INSERT, UPDATE, DELETE ON TABLE public.club_honours FROM anon, authenticated;
