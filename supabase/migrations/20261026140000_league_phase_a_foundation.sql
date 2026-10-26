-- 024 T010 (M1): league Phase A foundation.
-- Source: specs/024-team-league-phase-a/tasks.md T010; plan.md "Data model" and "RLS and SECURITY DEFINER rules".
-- Forward-only. New tables, one column, one helper function. No DROP, no TRUNCATE, no ALTER of an
-- existing policy, no change to public.session_participants.
-- Public reads of league_fixture_media go through a later RPC (M3, T035); nothing reads it directly here.
-- Live verification (owner-gated apply, T055; read-only SELECTs):
--   select column_name, column_default from information_schema.columns
--    where table_schema = 'public' and table_name = 'league_seasons' and column_name = 'tiebreak_version';
--   select to_regclass('public.league_fixture_media'), to_regclass('public.league_staff_grants');
--   select proname, prosecdef, proconfig from pg_proc where proname = 'is_league_staff';

SET lock_timeout = '8s';

-- ---------------------------------------------------------------------------
-- 1) league_seasons.tiebreak_version (FR-037). Existing rows take the v1 default; no backfill job.
-- ---------------------------------------------------------------------------
ALTER TABLE public.league_seasons
  ADD COLUMN IF NOT EXISTS tiebreak_version text NOT NULL DEFAULT 'v1-pts-gd-gs-h2h'
  CONSTRAINT league_seasons_tiebreak_version_check
    CHECK (tiebreak_version IN ('v1-pts-gd-gs-h2h', 'v2-pts-gd-gs-h2h-fairplay'));

-- ---------------------------------------------------------------------------
-- 2) league_fixture_media (FR-035). Pasted media links on a fixture.
-- RLS on. No policy for anon or authenticated: direct reads and writes are denied.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.league_fixture_media (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fixture_id   uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('full_match', 'veo', 'gallery')),
  url          text NOT NULL CHECK (url LIKE 'https://%' AND char_length(url) <= 2048),
  label        text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
  added_by     uuid NOT NULL REFERENCES auth.users(id),
  is_published boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_league_fixture_media_fixture ON public.league_fixture_media (fixture_id);

ALTER TABLE public.league_fixture_media ENABLE ROW LEVEL SECURITY;
-- Supabase default privileges grant ALL on new public tables to anon and authenticated; remove them.
REVOKE ALL ON public.league_fixture_media FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.league_fixture_media TO service_role;

-- ---------------------------------------------------------------------------
-- 3) league_staff_grants (FR-024, FR-025). Per-league, per-stage staff grants.
-- admin is never a stage: the check constraint is an allow-list of the seven stages.
-- SELECT own rows only. No INSERT, UPDATE or DELETE policy: writes come from M4 RPCs.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.league_staff_grants (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id   uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stages      text[] NOT NULL CHECK (
                cardinality(stages) BETWEEN 1 AND 7
                AND stages <@ ARRAY['setup', 'teams', 'fixtures', 'results', 'disputes', 'media', 'close']::text[]
              ),
  granted_by  uuid NOT NULL REFERENCES auth.users(id),
  expires_at  timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- One active grant per league and user. Revoked rows do not block a new grant.
CREATE UNIQUE INDEX IF NOT EXISTS league_staff_grants_active_unique
  ON public.league_staff_grants (league_id, user_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_league_staff_grants_user ON public.league_staff_grants (user_id);

ALTER TABLE public.league_staff_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.league_staff_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.league_staff_grants TO authenticated;
GRANT ALL ON public.league_staff_grants TO service_role;

CREATE POLICY "league_staff_grants read own"
  ON public.league_staff_grants FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- 4) is_league_staff(league, stage): true when the caller holds an active grant for that league
-- that contains the stage. Not revoked, not expired. Returns false for admin and for anonymous callers.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_league_staff(p_league_id uuid, p_stage text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
     AND p_stage IS NOT NULL
     AND p_stage <> 'admin'
     AND EXISTS (
       SELECT 1
         FROM public.league_staff_grants g
        WHERE g.league_id = p_league_id
          AND g.user_id = (SELECT auth.uid())
          AND g.revoked_at IS NULL
          AND (g.expires_at IS NULL OR g.expires_at > now())
          AND p_stage = ANY (g.stages)
     )
$$;

REVOKE ALL ON FUNCTION public.is_league_staff(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_league_staff(uuid, text) TO authenticated;
