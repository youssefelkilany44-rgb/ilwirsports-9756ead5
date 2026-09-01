-- Migration N4 & N5: Immutable League Standings Snapshot & Restrict Standings Recompute Execution
-- Tasks: 004/T064, 004/T065
-- PURPOSE:  Immutable league standings snapshot (N4) + narrowed EXECUTE on recompute (N5).
-- SCHEMA NOTE: the seasons table is public.league_seasons (created in
--   20260617211958). An earlier revision of this file referenced a bare
--   public.seasons, which does not exist and would have failed with 42P01.
-- ROLLBACK: DROP TABLE IF EXISTS public.league_standings_snapshot;
-- VERIFY:   SELECT to_regclass('public.league_standings_snapshot');

CREATE TABLE IF NOT EXISTS public.league_standings_snapshot (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  taken_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason TEXT NOT NULL,
  rows JSONB NOT NULL DEFAULT '[]'::jsonb,
  ordering_version TEXT NOT NULL DEFAULT '1.0.0',
  actor_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_standings_snapshot_season ON public.league_standings_snapshot (season_id, taken_at DESC);

ALTER TABLE public.league_standings_snapshot ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read league standings snapshot" ON public.league_standings_snapshot;
CREATE POLICY "Public read league standings snapshot"
  ON public.league_standings_snapshot FOR SELECT
  USING (true);

-- Immutable: revoke update and delete from all roles
REVOKE UPDATE, DELETE ON TABLE public.league_standings_snapshot FROM public, anon, authenticated;
REVOKE INSERT ON TABLE public.league_standings_snapshot FROM anon, authenticated;

-- Narrow execute on recompute_league_standings
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'recompute_league_standings'
  ) THEN
    REVOKE EXECUTE ON FUNCTION public.recompute_league_standings(uuid) FROM authenticated, anon;
    GRANT EXECUTE ON FUNCTION public.recompute_league_standings(uuid) TO service_role;
  END IF;
END $$;
