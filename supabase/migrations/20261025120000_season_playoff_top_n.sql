-- C3-E (2026-10-25): the season's playoff size is read from qualifier_rules by every close engine
-- and by the public playoff bracket. qualifier_rules is readable only by the season organizer and
-- platform admins (RLS), so the bracket reads the number through this definer function, which
-- returns the size and nothing else. The bracket is public, so anon may call it (the same size a
-- guest sees on the bracket). Idempotent: CREATE OR REPLACE and re-applied grants.

SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.season_playoff_top_n(p_season_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT q.top_n FROM public.qualifier_rules q WHERE q.season_id = p_season_id),
    8
  )
$$;

REVOKE ALL ON FUNCTION public.season_playoff_top_n(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.season_playoff_top_n(uuid) TO anon, authenticated;
