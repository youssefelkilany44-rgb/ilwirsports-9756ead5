-- 022 / Phase C live apply finding — conduct hash parity with the app.
--
-- 20261022090000 trimmed with btrim(x), which strips SPACES only. The default text ends in a
-- newline, so league_conduct_expected_hash() hashed "...ignored.\n" while the app
-- (src/lib/league-conduct.ts, String.prototype.trim) hashes "...ignored." — two different
-- answers for "which text is in force". The join gate uses the app hash, so nothing was
-- refused, but the DB function must give the same answer. Trim the same whitespace set.
--
-- Forward-only. Idempotent (CREATE OR REPLACE keeps existing grants). No data is touched.
SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.league_conduct_effective_markdown(p_season_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    NULLIF(btrim(s.code_of_conduct_md, E' \t\r\n\f\v'), ''),
    public.league_conduct_default_markdown()
  )
    FROM public.league_seasons s
   WHERE s.id = p_season_id;
$$;

CREATE OR REPLACE FUNCTION public.league_conduct_expected_hash(p_season_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT encode(sha256(convert_to(btrim(public.league_conduct_effective_markdown(p_season_id), E' \t\r\n\f\v'), 'UTF8')), 'hex');
$$;

-- Least privilege restated here (no-op on a DB that already ran 20261022090000, where anon was revoked):
-- the caller never picks the text in force, so anon never needs these.
REVOKE ALL ON FUNCTION public.league_conduct_effective_markdown(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.league_conduct_expected_hash(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_conduct_effective_markdown(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.league_conduct_expected_hash(uuid) TO authenticated, service_role;
