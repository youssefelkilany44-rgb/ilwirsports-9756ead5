-- 022 / lane LG / T031 — FR-040 server-side conduct acceptance.
--
-- Live problem this fixes: acceptance of the Honours Code of Conduct was a
-- localStorage flag (`src/lib/honours-code.ts`, `HONOURS_CODE_LS_KEY`). It was
-- per-device, unverifiable, and trivially bypassed — a player could accept on
-- one browser and report a match from another, and nobody could ever prove who
-- agreed to what. A conduct code that cannot be evidenced is not a conduct code.
--
-- What this adds:
--   * `league_conduct_acceptances` — one row per (user, season, version_hash),
--     RLS own-rows, staff read.
--   * `accept_league_conduct(season_id, version_hash)` — SECURITY DEFINER,
--     pinned to `auth.uid()`. The client never supplies the user id.
--   * `league_conduct_expected_hash(season_id)` — the server's own answer for
--     "which text is in force", so a caller cannot pick its own version.
--   * a backfill that writes `legacy` for players already in a season, so the
--     new gate never locks out someone who already competed.
--
-- The hash contract: sha256 of the EFFECTIVE conduct text = the season's
-- `code_of_conduct_md` when the organizer set one, otherwise the default text in
-- `src/lib/honours-code.ts` (DEFAULT_CONDUCT_MARKDOWN below mirrors it, and
-- `022-lg-conduct-acceptance.pglite.test.ts` asserts the two stay equal).
--
-- Deliberate choices (documented so Phase C does not "improve" them):
--  - The RPC records acceptance; it does NOT decide eligibility. The decision
--    (is this the hash in force?) belongs to the server functions, which hold
--    the season row. Keeping them apart means the hash rule can change without
--    a migration.
--  - `ON CONFLICT DO NOTHING` + re-SELECT: accepting twice is a no-op, and the
--    first acceptance timestamp is never rewritten.
--  - UPDATE/INSERT only. No TRUNCATE, no DELETE.
--
-- Forward-only. Idempotent. No TRUNCATE. Safe to re-run.

SET lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.league_conduct_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  version_hash text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  -- The hash path writes exactly 64 hex chars (sha256). 'legacy' is the one
  -- reserved non-hex literal the backfill writes for players who already
  -- competed, and it can never collide with a real sha256.
  CONSTRAINT league_conduct_acceptances_hash_shape
    CHECK (version_hash = 'legacy' OR version_hash ~ '^[0-9a-f]{64}$')
);

-- Re-run safety: an earlier apply may have created the table with the wider
-- 6-128 check, and CREATE TABLE IF NOT EXISTS would not replace it.
ALTER TABLE public.league_conduct_acceptances
  DROP CONSTRAINT IF EXISTS league_conduct_acceptances_hash_shape;
ALTER TABLE public.league_conduct_acceptances
  ADD CONSTRAINT league_conduct_acceptances_hash_shape
  CHECK (version_hash = 'legacy' OR version_hash ~ '^[0-9a-f]{64}$');

COMMENT ON TABLE public.league_conduct_acceptances IS
  '022/T031 FR-040: who accepted which conduct text, per season. Own rows only; staff read.';

CREATE UNIQUE INDEX IF NOT EXISTS league_conduct_acceptances_uq
  ON public.league_conduct_acceptances (user_id, season_id, version_hash);

CREATE INDEX IF NOT EXISTS league_conduct_acceptances_season_idx
  ON public.league_conduct_acceptances (season_id, accepted_at DESC);

ALTER TABLE public.league_conduct_acceptances ENABLE ROW LEVEL SECURITY;

-- Writes are RPC-only. There is deliberately NO client INSERT policy: a direct
-- insert would let a caller record any version_hash without the server deciding
-- which text is in force. An earlier draft created this policy; drop it on re-run.
DROP POLICY IF EXISTS "conduct_own_insert" ON public.league_conduct_acceptances;

DROP POLICY IF EXISTS "conduct_own_select" ON public.league_conduct_acceptances;
CREATE POLICY "conduct_own_select"
  ON public.league_conduct_acceptances
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Staff read every acceptance: an organizer must be able to show that a player
-- agreed before filing a dispute. Write access stays with the RPC alone.
DROP POLICY IF EXISTS "conduct_staff_select" ON public.league_conduct_acceptances;
CREATE POLICY "conduct_staff_select"
  ON public.league_conduct_acceptances
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'moderator')
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- The default text. Mirrors `src/lib/honours-code.ts` HONOURS_PILLARS; the
-- PGlite test hashes this exact string against the TS constant so the two
-- cannot drift apart silently.
CREATE OR REPLACE FUNCTION public.league_conduct_default_markdown()
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT $md$# ILWIR Honours — Code of Conduct

**Show up, on time.** Confirm only what you can honour. Late or no-show without notice costs your reliability score.

**Play it clean.** No ball abuse, no racquet abuse, no calling lines in your own favour. Report the true score.

**Respect every player.** Every background, every level, every language. Trash talk that targets a person is not banter.

**Protect the young.** Players under 18 play with a parent or guardian monitoring. Adults never arrange private contact.

**Zero tolerance.** Harassment of any kind ends a season. Report it in-app — it is reviewed, not ignored.
$md$;
$$;

-- The text in force for a season: the organizer's own, else the default.
CREATE OR REPLACE FUNCTION public.league_conduct_effective_markdown(p_season_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    NULLIF(btrim(s.code_of_conduct_md), ''),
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
  -- btrim first: the client hashes the trimmed markdown, so a trailing newline
  -- in a hand-written organizer text must not invalidate every acceptance.
  SELECT encode(sha256(convert_to(btrim(public.league_conduct_effective_markdown(p_season_id)), 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.accept_league_conduct(
  p_season_id uuid,
  p_version_hash text
)
RETURNS public.league_conduct_acceptances
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _row public.league_conduct_acceptances;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION '[conduct_required] sign in before joining a season'
      USING ERRCODE = '28000';
  END IF;

  IF p_version_hash IS NULL OR p_version_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION '[conduct_required] a conduct version hash is required'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.league_seasons WHERE id = p_season_id) THEN
    RAISE EXCEPTION 'season_not_found' USING ERRCODE = 'no_data_found';
  END IF;

  INSERT INTO public.league_conduct_acceptances (user_id, season_id, version_hash)
  VALUES (_uid, p_season_id, p_version_hash)
  ON CONFLICT (user_id, season_id, version_hash) DO NOTHING;

  SELECT * INTO _row
    FROM public.league_conduct_acceptances
   WHERE user_id = _uid
     AND season_id = p_season_id
     AND version_hash = p_version_hash;

  RETURN _row;
END;
$$;

-- Backfill: everyone already in a season has, by competing in it, accepted the
-- code that was in force. `legacy` is a reserved hash that never matches a real
-- sha256 (it is not hex), so it can never be produced by the hash path and can
-- only ever mean "this predates the ledger".
INSERT INTO public.league_conduct_acceptances (user_id, season_id, version_hash)
SELECT fp.user_id, fp.season_id, 'legacy'
  FROM public.flex_players fp
WHERE NOT EXISTS (
  SELECT 1 FROM public.league_conduct_acceptances a
   WHERE a.user_id = fp.user_id AND a.season_id = fp.season_id
)
ON CONFLICT (user_id, season_id, version_hash) DO NOTHING;

INSERT INTO public.league_conduct_acceptances (user_id, season_id, version_hash)
SELECT lt.captain_user_id, lt.season_id, 'legacy'
  FROM public.league_teams lt
WHERE lt.captain_user_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.league_conduct_acceptances a
     WHERE a.user_id = lt.captain_user_id AND a.season_id = lt.season_id
  )
ON CONFLICT (user_id, season_id, version_hash) DO NOTHING;

-- Squad members (league_team_players) who are not the captain and not a flex
-- player also already competed in the season.
INSERT INTO public.league_conduct_acceptances (user_id, season_id, version_hash)
SELECT DISTINCT tp.user_id, lt.season_id, 'legacy'
  FROM public.league_team_players tp
  JOIN public.league_teams lt ON lt.id = tp.team_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.league_conduct_acceptances a
   WHERE a.user_id = tp.user_id AND a.season_id = lt.season_id
)
ON CONFLICT (user_id, season_id, version_hash) DO NOTHING;

REVOKE ALL ON FUNCTION public.accept_league_conduct(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_league_conduct(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.accept_league_conduct(uuid, text) TO authenticated;

-- Table: own-row SELECT only for signed-in players (staff read via policy).
-- INSERT is revoked: acceptances are written by accept_league_conduct alone.
-- Phase C re-review: revoke everything (UPDATE/DELETE/TRUNCATE included) and grant back SELECT only.
REVOKE ALL ON public.league_conduct_acceptances FROM PUBLIC, anon, authenticated;
REVOKE INSERT ON public.league_conduct_acceptances FROM authenticated;
GRANT SELECT ON public.league_conduct_acceptances TO authenticated;

-- Helper functions: the caller never picks the text in force, so anon never
-- needs to ask for it. Authenticated (the gate) and service_role (server
-- functions) may call them.
REVOKE ALL ON FUNCTION public.league_conduct_default_markdown() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.league_conduct_effective_markdown(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.league_conduct_expected_hash(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_conduct_default_markdown() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.league_conduct_effective_markdown(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.league_conduct_expected_hash(uuid) TO authenticated, service_role;
