-- ILWIR — restore the three public reads that are silently dark in production.
--
-- MEASURED with the anon publishable key against the live REST endpoint,
-- 2026-09-07 (no service credential, no writes):
--
--   GET /sports?select=id            -> 200, Content-Range */0
--   GET /clubs?select=id             -> 200, Content-Range */0
--   GET /sponsors?select=id          -> 200, Content-Range */0
--   GET /sessions?select=id,sports(name)
--                                    -> 200, sport_id populated, "sports": null
--
--   control, same probe, same key:
--   GET /sessions   -> 24 rows      GET /leagues -> 4 rows
--   GET /venues     -> 81 rows      GET /tournaments -> 1 row
--   GET /profiles?select=id,display_name,is_public -> rows
--
-- The controls matter. `sessions public read`, `tournaments public read when
-- listed` and `profiles public read when listed` were all created by migration
-- 20260526194109 and all still work, so that migration was applied. The `sports`
-- and `clubs` policies from the SAME migration return nothing. They are not in
-- production any more. `sponsors` never had a SELECT policy in this repo at all
-- — only a GRANT (20260702061659), which without a policy means zero rows.
--
-- A 200 with an empty body is the worst failure shape this app has: nothing is
-- logged, nothing alerts, and the page renders its shell. The visible damage:
--
--   * every public session card loses its sport name (the embed resolves to
--     null even though sport_id is set and the sport row exists)
--   * /clubs shows a directory with no clubs, while sitemap-clubs.xml — built
--     with the service role — advertises 105 club URLs to Google
--   * the homepage sponsor rail is empty for every logged-out visitor
--
-- NOT A BLANKET RE-OPEN. `clubs` carries moderation columns (suspended_by,
-- suspended_reason, suspended_at). Restoring a table-wide anon read would
-- publish who suspended a club and why, to anyone who asks for that column by
-- name over REST. anon gets column-level SELECT instead, and a policy that
-- excludes suspended clubs outright. `authenticated` is untouched: its policies
-- work today and narrowing them here would break signed-in club surfaces for no
-- security gain.

begin;

-- ---------------------------------------------------------------------------
-- 1) READ-ONLY. What is actually reachable right now, per role.
--    Run this section first and keep the output: it is the before-picture.
-- ---------------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM public.sports)                                     AS sports_rows,
  (SELECT count(*) FROM public.clubs WHERE is_public AND NOT suspended)    AS clubs_public_rows,
  (SELECT count(*) FROM public.clubs WHERE suspended)                      AS clubs_suspended_rows,
  (SELECT count(*) FROM public.sponsors WHERE active)                      AS sponsors_active_rows,
  (SELECT count(*) FROM pg_policies
     WHERE schemaname='public' AND tablename='sports' AND 'anon' = ANY(roles))    AS sports_anon_policies,
  (SELECT count(*) FROM pg_policies
     WHERE schemaname='public' AND tablename='clubs' AND 'anon' = ANY(roles))     AS clubs_anon_policies,
  (SELECT count(*) FROM pg_policies
     WHERE schemaname='public' AND tablename='sponsors' AND 'anon' = ANY(roles))  AS sponsors_anon_policies;

-- ---------------------------------------------------------------------------
-- 2) sports — a lookup table. id, name, slug, icon, created_at. Nothing here
--    is private, and a session card cannot name its own sport without it.
-- ---------------------------------------------------------------------------
GRANT SELECT ON public.sports TO anon, authenticated;

DROP POLICY IF EXISTS "sports public read" ON public.sports;
CREATE POLICY "sports public read"
  ON public.sports FOR SELECT TO anon
  USING (true);

-- ---------------------------------------------------------------------------
-- 3) sponsors — public marketing rows. `active` is the publish switch; an
--    inactive sponsor is not a private sponsor, it is an unpublished one, and
--    it stays unpublished.
-- ---------------------------------------------------------------------------
GRANT SELECT ON public.sponsors TO anon, authenticated;

DROP POLICY IF EXISTS "sponsors public read" ON public.sponsors;
CREATE POLICY "sponsors public read"
  ON public.sponsors FOR SELECT TO anon
  USING (active = true);

-- ---------------------------------------------------------------------------
-- 4) clubs — public listing rows only, and only the columns a listing needs.
--
--    The column grant is built from a list rather than written literally
--    because `listing_kind` ships in migration 20260828140000, which may not be
--    applied here yet; naming a missing column would abort the whole migration.
--    Only columns that actually exist are granted, and a column added to this
--    table LATER is not granted by this migration — private until someone
--    decides otherwise. That is the intended default.
-- ---------------------------------------------------------------------------
REVOKE SELECT ON public.clubs FROM anon;

DO $$
DECLARE
  wanted text[] := ARRAY[
    'id', 'name', 'slug', 'description', 'logo_url', 'banner_url',
    'region', 'city', 'country_code', 'member_count', 'sport_id',
    'is_recruiting', 'is_public', 'featured', 'reliability_pct',
    'listing_kind', 'join_policy', 'owner_id', 'tags', 'suspended',
    'created_at', 'updated_at'
  ];
  present text;
BEGIN
  SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attname)
    INTO present
  FROM pg_attribute a
  WHERE a.attrelid = 'public.clubs'::regclass
    AND a.attnum > 0
    AND NOT a.attisdropped
    AND a.attname = ANY(wanted);

  IF present IS NULL THEN
    RAISE EXCEPTION 'clubs: none of the expected public columns exist';
  END IF;

  -- `suspended` is granted on purpose: the listing query filters on it, and a
  -- filter over a column the caller cannot select is a permission error.
  -- suspended_by / suspended_reason / suspended_at are NOT in the list.
  EXECUTE format('GRANT SELECT (%s) ON public.clubs TO anon', present);
  RAISE NOTICE 'clubs: granted anon SELECT on %', present;
END
$$;

DROP POLICY IF EXISTS "clubs public read when listed" ON public.clubs;
CREATE POLICY "clubs public read when listed"
  ON public.clubs FOR SELECT TO anon
  USING (is_public = true AND suspended = false);

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 5) VERIFY. All three must be true, and the fourth must be FALSE.
-- ---------------------------------------------------------------------------
SELECT
  has_table_privilege('anon', 'public.sports', 'SELECT')                      AS anon_reads_sports,
  has_table_privilege('anon', 'public.sponsors', 'SELECT')                    AS anon_reads_sponsors,
  has_column_privilege('anon', 'public.clubs', 'name', 'SELECT')              AS anon_reads_club_name,
  has_column_privilege('anon', 'public.clubs', 'suspended_reason', 'SELECT')  AS anon_reads_suspension_reason,
  has_table_privilege('anon', 'public.clubs', 'INSERT')                       AS anon_can_write_clubs;

commit;
