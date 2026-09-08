// Disposable SQL check for supabase/migrations/20260907050000.
//
// This does NOT prove production behaviour — production is where the policies
// are actually missing. What it proves is that the migration parses, that the
// DO block grants only columns that exist, that anon ends up able to read a
// listed club and unable to read its suspension reason, and that a suspended
// club stays out of the public listing. A migration the owner has to run by
// hand should never fail on a typo in front of them.
//
// Run: node scripts/verify-public-read-repair.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const { PGlite } = await import(
  new URL(".qa/commerce-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js", root).href
);
const db = new PGlite();
let passed = 0;
const ok = (name) => console.log(`PASS ${++passed} ${name}`);

async function role(name) {
  await db.exec(`RESET ROLE; SET ROLE ${name}`);
}
async function rows(query) {
  return (await db.query(query)).rows;
}
async function denied(query, what) {
  // No SAVEPOINT here: these probes run outside a transaction block, and a
  // permission error on a bare statement does not poison a session the way it
  // would inside one.
  let caught;
  try {
    await db.query(query);
  } catch (error) {
    caught = error;
  }
  assert.ok(caught, `expected ${what} to be denied`);
  assert.match(caught.message, /permission denied/, what);
}

try {
  // A fixture shaped like production for the columns this migration touches.
  await db.exec(`
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    GRANT USAGE ON SCHEMA public TO anon, authenticated;

    CREATE TABLE public.sports (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
      slug text NOT NULL, icon text, created_at timestamptz NOT NULL DEFAULT now());

    CREATE TABLE public.sponsors (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
      active boolean NOT NULL DEFAULT true, homepage_visible boolean NOT NULL DEFAULT true,
      featured boolean NOT NULL DEFAULT false, tier text, website text,
      logo_url text, banner_url text, description text, tagline text,
      glow_color text, sort_order integer NOT NULL DEFAULT 0,
      play_page_order integer NOT NULL DEFAULT 0,
      show_on_play_page boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now());

    CREATE TABLE public.clubs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, slug text NOT NULL,
      description text, logo_url text, banner_url text, region text, city text,
      country_code text, member_count integer NOT NULL DEFAULT 0, sport_id uuid,
      is_recruiting boolean NOT NULL DEFAULT true, is_public boolean NOT NULL DEFAULT false,
      featured boolean NOT NULL DEFAULT false, reliability_pct numeric,
      join_policy text NOT NULL DEFAULT 'open', owner_id uuid NOT NULL,
      tags text[] NOT NULL DEFAULT '{}', suspended boolean NOT NULL DEFAULT false,
      suspended_at timestamptz, suspended_by uuid, suspended_reason text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now());
    -- listing_kind is deliberately ABSENT: migration 20260828140000 may not be
    -- applied, and the DO block must survive that.

    ALTER TABLE public.sports   ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.sponsors ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.clubs    ENABLE ROW LEVEL SECURITY;

    -- The pre-repair state: table grants present, anon policies absent. This is
    -- what makes the live probes return 200 with nothing in the body.
    GRANT SELECT ON public.clubs TO anon, authenticated;

    INSERT INTO public.sports(name, slug) VALUES ('Futsal','futsal');
    INSERT INTO public.sponsors(name, active) VALUES ('Live Sponsor', true), ('Retired Sponsor', false);
    INSERT INTO public.clubs(name, slug, owner_id, is_public, suspended, suspended_reason)
      VALUES ('Listed FC','listed-fc', gen_random_uuid(), true, false, null),
             ('Private FC','private-fc', gen_random_uuid(), false, false, null),
             ('Banned FC','banned-fc', gen_random_uuid(), true, true, 'repeated no-shows');
  `);

  await role("anon");
  assert.equal((await rows("SELECT id FROM clubs")).length, 0, "control: anon starts blind");
  await role("postgres");
  ok("fixture reproduces the pre-repair state: grant present, zero rows returned");

  await db.exec(await readFile(new URL("supabase/migrations/20260907050000_public_read_sports_clubs_sponsors.sql", root), "utf8"));
  ok("migration applies");

  await db.exec(await readFile(new URL("supabase/migrations/20260907050000_public_read_sports_clubs_sponsors.sql", root), "utf8"));
  ok("migration replays without error");

  await role("anon");
  assert.deepEqual((await rows("SELECT slug FROM sports")).map((r) => r.slug), ["futsal"]);
  ok("anon can name a sport again");

  assert.deepEqual((await rows("SELECT name FROM sponsors ORDER BY name")).map((r) => r.name), ["Live Sponsor"]);
  ok("anon sees active sponsors only");

  assert.deepEqual((await rows("SELECT slug FROM clubs ORDER BY slug")).map((r) => r.slug), ["listed-fc"]);
  ok("anon sees listed clubs, and neither the private nor the suspended one");

  await denied("SELECT suspended_reason FROM clubs", "clubs.suspended_reason");
  await denied("SELECT suspended_by FROM clubs", "clubs.suspended_by");
  await denied("SELECT suspended_at FROM clubs", "clubs.suspended_at");
  ok("anon cannot read the moderation trail by asking for it directly");

  // The listing filters on `suspended`; PostgREST would 42501 if it were not granted.
  assert.equal((await rows("SELECT slug FROM clubs WHERE suspended = false")).length, 1);
  ok("anon can still FILTER on suspended, which the listing query does");

  await denied("UPDATE clubs SET name='x'", "clubs write");
  await denied("INSERT INTO sponsors(name) VALUES ('x')", "sponsors write");
  ok("no write path was opened");

  await role("postgres");
  assert.equal((await rows("SELECT count(*)::int AS n FROM clubs")).at(0).n, 3);
  assert.equal((await rows("SELECT suspended_reason FROM clubs WHERE slug='banned-fc'")).at(0).suspended_reason, "repeated no-shows");
  ok("the owner still holds every row and every column");

  console.log(`PASS ${passed} cases. Fixture only; production is where these policies are actually missing.`);
} catch (error) {
  console.error("FAIL", error.code ?? "assertion", error.message, error.where ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
