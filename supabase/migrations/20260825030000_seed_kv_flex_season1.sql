-- =============================================================================
-- 20260825030000 — Klang Valley Flex Leagues · Season 1 seed (SQL-side)
-- =============================================================================
-- Complements the admin-fn seeder (seedSeasonOneLeagues in
-- admin-leagues.functions.ts). This migration makes the seed OWNER-APPLIABLE
-- directly in Supabase without needing an admin session:
--
--   1. Relaxes league_divisions.code CHECK to accept custom division codes
--      (PREMIER/CHALLENGER/OPEN/NOVICE/TIER1/TIER2/TIER3) alongside the
--      canonical E/A/B/C/V. Forward-only: old rows always valid under the new
--      check; re-run safe (drops + re-adds by name).
--   2. Seeds the 4 flagship leagues with an open Season 1 each, review_status
--      'approved', status 'active' (league) + 'open' (season = registration
--      open). Idempotent via slug UNIQUE look-up.
--   3. organizer_id is resolved from the first existing 'admin' user_role so
--      the NOT NULL FK to auth.users is satisfied without a session.
--
-- All inserts are guarded: a league that already exists (any owner) is never
-- touched; its missing Season 1 is added only when it has zero seasons.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Division code vocabulary — canonical + ladder/custom codes.
-- -----------------------------------------------------------------------------
ALTER TABLE public.league_divisions
  DROP CONSTRAINT IF EXISTS league_divisions_code_check;

ALTER TABLE public.league_divisions
  ADD CONSTRAINT league_divisions_code_check
  CHECK (
    code IN (
      'E','A','B','C','V',                       -- canonical Glicko bands
      'PREMIER','CHALLENGER',                    -- doubles tiers
      'OPEN','NOVICE',                           -- ladder tiers
      'TIER1','TIER2','TIER3'                    -- badminton tiers
    )
  );

-- -----------------------------------------------------------------------------
-- 2) Resolve a platform organizer.
--
--    This previously read ONLY `user_roles` and raised `seed_requires_admin_user`
--    when it found nothing, which aborted the whole seed on any instance whose
--    admin is recorded somewhere else (or whose role rows had not been
--    backfilled yet). The organizer is only used as a discovery-ownership FK,
--    so a strictly-ordered fallback chain is both safe and enough:
--
--      1. user_roles.role = 'admin'   (the intended source of truth)
--      2. profiles                    (oldest account — the founder in practice)
--      3. auth.users                  (oldest account; satisfies the NOT NULL FK)
--
--    Only a genuinely empty instance (no users at all) still fails, and that
--    failure is correct: there is no one to own the seeded leagues.
--
--    Exposed as a function so every DO block below resolves it identically
--    instead of repeating the user_roles-only lookup.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._seed_resolve_organizer()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_organizer uuid;
BEGIN
  SELECT ur.user_id INTO v_organizer
  FROM public.user_roles ur
  WHERE ur.role = 'admin'
  ORDER BY ur.user_id
  LIMIT 1;
  IF v_organizer IS NOT NULL THEN
    RETURN v_organizer;
  END IF;

  BEGIN
    SELECT pr.id INTO v_organizer
    FROM public.profiles pr
    ORDER BY pr.created_at NULLS LAST, pr.id
    LIMIT 1;
  EXCEPTION WHEN undefined_column OR undefined_table THEN
    -- Older schemas may lack profiles.created_at; fall through to auth.users.
    v_organizer := NULL;
  END;
  IF v_organizer IS NOT NULL THEN
    RETURN v_organizer;
  END IF;

  SELECT au.id INTO v_organizer
  FROM auth.users au
  ORDER BY au.created_at NULLS LAST, au.id
  LIMIT 1;

  RETURN v_organizer; -- may be NULL only on a completely empty instance
END;
$fn$;

DO $$
BEGIN
  IF public._seed_resolve_organizer() IS NULL THEN
    RAISE EXCEPTION 'seed_requires_admin_user'
      USING HINT = 'No admin, profile or auth user exists yet. Create a user before applying the Season 1 seed.';
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 3) The four flagship leagues + open Season 1 + divisions.
--    Per-league DO block keeps failure messages precise and re-runs cheap.
-- -----------------------------------------------------------------------------

-- 3a. KL Tennis Singles Flex League — RM 30.00, canonical divisions ----------
DO $$
DECLARE
  v_org uuid := public._seed_resolve_organizer();
  v_league uuid;
BEGIN
  SELECT id INTO v_league FROM public.leagues WHERE slug = 'kl-tennis-singles-flex-league-s1';
  IF v_league IS NULL THEN
    INSERT INTO public.leagues (name, slug, sport, city, region, description, organizer_id, format, status, review_status)
    VALUES (
      'KL Tennis Singles Flex League',
      'kl-tennis-singles-flex-league-s1',
      'tennis', 'Kuala Lumpur', 'Klang Valley',
      'Inaugural KL tennis singles flex league. Play ranked opponents on your schedule; Glicko-rated across E/A/B/C/V divisions.',
      v_org, 'flex_singles', 'active', 'approved'
    ) RETURNING id INTO v_league;

    INSERT INTO public.league_divisions (league_id, code, name, min_rating, max_rating, sort) VALUES
      (v_league,'E','Elite',1800,NULL,0),
      (v_league,'A','Division A',1600,1799,1),
      (v_league,'B','Division B',1400,1599,2),
      (v_league,'C','Division C',NULL,1399,3),
      (v_league,'V','Veterans',NULL,NULL,4);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.league_seasons s WHERE s.league_id = v_league AND s.name = 'Season 1') THEN
    INSERT INTO public.league_seasons (league_id, name, entry_fee_cents, currency, max_teams, status)
    VALUES (v_league, 'Season 1', 3000, 'MYR', 32, 'open');
  END IF;
END $$;

-- 3b. Selangor Padel Doubles Flex League — RM 60.00/pair, Premier/Challenger -
DO $$
DECLARE
  v_org uuid := public._seed_resolve_organizer();
  v_league uuid;
BEGIN
  SELECT id INTO v_league FROM public.leagues WHERE slug = 'selangor-padel-doubles-flex-league-s1';
  IF v_league IS NULL THEN
    INSERT INTO public.leagues (name, slug, sport, city, region, description, organizer_id, format, status, review_status)
    VALUES (
      'Selangor Padel Doubles Flex League',
      'selangor-padel-doubles-flex-league-s1',
      'padel', 'Shah Alam', 'Selangor',
      'Selangor-wide padel doubles flex league. Register a pair and climb the Premier or Challenger division across the season.',
      v_org, 'flex_doubles', 'active', 'approved'
    ) RETURNING id INTO v_league;

    INSERT INTO public.league_divisions (league_id, code, name, sort) VALUES
      (v_league,'PREMIER','Premier',0),
      (v_league,'CHALLENGER','Challenger',1);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.league_seasons s WHERE s.league_id = v_league AND s.name = 'Season 1') THEN
    INSERT INTO public.league_seasons (league_id, name, entry_fee_cents, currency, max_teams, status)
    VALUES (v_league, 'Season 1', 6000, 'MYR', 32, 'open');
  END IF;
END $$;

-- 3c. Subang Jaya Pickleball Singles Ladder — RM 25.00, Open/Novice ----------
DO $$
DECLARE
  v_org uuid := public._seed_resolve_organizer();
  v_league uuid;
BEGIN
  SELECT id INTO v_league FROM public.leagues WHERE slug = 'subang-jaya-pickleball-singles-ladder-s1';
  IF v_league IS NULL THEN
    INSERT INTO public.leagues (name, slug, sport, city, region, description, organizer_id, format, status, review_status)
    VALUES (
      'Subang Jaya Pickleball Singles Ladder',
      'subang-jaya-pickleball-singles-ladder-s1',
      'pickleball', 'Subang Jaya', 'Selangor',
      'Subang Jaya pickleball singles flex ladder — Open and Novice rungs, challenge up and defend your spot.',
      v_org, 'flex_singles', 'active', 'approved'
    ) RETURNING id INTO v_league;

    INSERT INTO public.league_divisions (league_id, code, name, sort) VALUES
      (v_league,'OPEN','Open',0),
      (v_league,'NOVICE','Novice',1);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.league_seasons s WHERE s.league_id = v_league AND s.name = 'Season 1') THEN
    INSERT INTO public.league_seasons (league_id, name, entry_fee_cents, currency, max_teams, status)
    VALUES (v_league, 'Season 1', 2500, 'MYR', 32, 'open');
  END IF;
END $$;

-- 3d. Petaling Jaya Badminton Singles League — RM 25.00, Tier 1/2/3 ----------
DO $$
DECLARE
  v_org uuid := public._seed_resolve_organizer();
  v_league uuid;
BEGIN
  SELECT id INTO v_league FROM public.leagues WHERE slug = 'pj-badminton-singles-league-s1';
  IF v_league IS NULL THEN
    INSERT INTO public.leagues (name, slug, sport, city, region, description, organizer_id, format, status, review_status)
    VALUES (
      'Petaling Jaya Badminton Singles League',
      'pj-badminton-singles-league-s1',
      'badminton', 'Petaling Jaya', 'Selangor',
      'Petaling Jaya badminton singles flex league across three tiers — Tier 1 competitive, Tier 3 social start.',
      v_org, 'flex_singles', 'active', 'approved'
    ) RETURNING id INTO v_league;

    INSERT INTO public.league_divisions (league_id, code, name, sort) VALUES
      (v_league,'TIER1','Tier 1',0),
      (v_league,'TIER2','Tier 2',1),
      (v_league,'TIER3','Tier 3',2);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.league_seasons s WHERE s.league_id = v_league AND s.name = 'Season 1') THEN
    INSERT INTO public.league_seasons (league_id, name, entry_fee_cents, currency, max_teams, status)
    VALUES (v_league, 'Season 1', 2500, 'MYR', 32, 'open');
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4) Post-seed guard: every seeded league must be publicly discoverable
--    (review_status approved + non-draft status) with exactly one Season 1.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_bad int;
BEGIN
  SELECT count(*) INTO v_bad
  FROM public.leagues l
  WHERE l.slug IN (
    'kl-tennis-singles-flex-league-s1',
    'selangor-padel-doubles-flex-league-s1',
    'subang-jaya-pickleball-singles-ladder-s1',
    'pj-badminton-singles-league-s1'
  )
  AND (
    l.review_status <> 'approved'
    OR l.status = 'draft'
    OR NOT EXISTS (
      SELECT 1 FROM public.league_seasons s
      WHERE s.league_id = l.id AND s.name = 'Season 1' AND s.status = 'open'
    )
  );
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'seed_postcondition_failed: % seeded league(s) not publicly joinable', v_bad;
  END IF;
END $$;
