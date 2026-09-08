-- DRAFT — ILWIR Wave 3 (clubs): guest-discoverable directory read.
--
-- STATUS: DRAFT. Never in supabase/migrations/. Owner applies by hand after
-- review. Idempotent: safe to run twice, and safe to run before OR after
-- 20260907050000_public_read_sports_clubs_sponsors (same policy names and
-- shapes; the second apply is a no-op replacement). If that file is already
-- applied, §1 below reports healthy and §§2–3 change nothing.
--
-- WHY (measured live 2026-09-08, anon publishable key, read-only):
--   GET /clubs?select=id   → 200, 0 rows
--   GET /sports?select=id  → 200, 0 rows
--   GET /sessions?select=id (+ sports embed) → 200, 24 rows, sport_id set,
--     every sports embed null
-- The sessions control proves the probe key works and the sessions anon
-- policy is present. Sports rows MUST exist (sessions reference them), so a
-- zero-row anon sports read is an RLS absence, not empty data. Clubs are
-- advertised at 105+ URLs by the service-role sitemap while anon sees zero —
-- same shape. Product requires a guest-discoverable directory, but
-- listClubs/listMyClubs/getClubDetail all sit behind requireSupabaseAuth, so
-- until anon REST reads again, guests have no directory at all.
--
-- SCOPE: clubs + sports anon SELECT only. No sponsors (that ships in
-- 20260907050000 if the owner wants it), no writes, no authenticated-policy
-- changes. Moderation columns (suspended_by/reason/at) are never granted.

begin;

-- ---------------------------------------------------------------------------
-- §1) BEFORE-PICTURE. Keep the output: it is the evidence this draft acted on.
-- ---------------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM public.clubs WHERE is_public AND NOT suspended)    AS clubs_public_rows,
  (SELECT count(*) FROM public.sports)                                     AS sports_rows,
  (SELECT count(*) FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'clubs'
       AND 'anon' = ANY (roles))                                           AS clubs_anon_policies,
  (SELECT count(*) FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'sports'
       AND 'anon' = ANY (roles))                                           AS sports_anon_policies;

-- ---------------------------------------------------------------------------
-- §2) sports — lookup table. A session card cannot name its sport without it,
-- and the find_sessions connector cannot resolve a sport server-side.
-- ---------------------------------------------------------------------------
GRANT SELECT ON public.sports TO anon, authenticated;

DROP POLICY IF EXISTS "sports public read" ON public.sports;
CREATE POLICY "sports public read"
  ON public.sports FOR SELECT TO anon
  USING (true);

-- ---------------------------------------------------------------------------
-- §3) clubs — public listing rows only, listing columns only.
-- `listing_kind` / `join_policy` may not exist yet (they ship in
-- 20260828140000 / 20260831090000), so the grant is built from the columns
-- that actually exist. A column added LATER stays private until decided.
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
    AND a.attname = ANY (wanted);

  IF present IS NULL THEN
    RAISE EXCEPTION 'clubs: none of the expected public columns exist';
  END IF;

  -- `suspended` is granted on purpose: the listing filter reads it, and a
  -- filter over an ungranted column is a permission error. suspended_by /
  -- suspended_reason / suspended_at are NOT in the list, by design.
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
-- §4) VERIFY. First three must be TRUE, last two FALSE. Abort the apply if not.
-- ---------------------------------------------------------------------------
SELECT
  has_table_privilege('anon', 'public.sports', 'SELECT')                     AS anon_reads_sports,
  has_column_privilege('anon', 'public.clubs', 'name', 'SELECT')              AS anon_reads_club_name,
  (SELECT count(*) > 0 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'clubs'
       AND policyname = 'clubs public read when listed')                     AS clubs_policy_present,
  has_column_privilege('anon', 'public.clubs', 'suspended_reason', 'SELECT')  AS anon_reads_suspension_reason,
  has_table_privilege('anon', 'public.clubs', 'INSERT')                       AS anon_can_write_clubs;

commit;
