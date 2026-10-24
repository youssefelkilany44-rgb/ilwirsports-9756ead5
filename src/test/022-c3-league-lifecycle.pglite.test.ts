/**
 * C3-E Task 2 — league archive visibility and guarded deletion.
 *
 * Both lifecycle migrations execute in PGlite; no live database is touched.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const STATUS_MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026090000_league_lifecycle_archive_status.sql"),
  "utf8",
);
const LIFECYCLE_MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026090100_league_lifecycle_guarded_delete.sql"),
  "utf8",
);
const CORRECTION_MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026110000_league_lifecycle_season_delete_and_confirm_state.sql"),
  "utf8",
);

const LEAGUE = "11111111-1111-4111-8111-111111111111";
const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const NON_OWNER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PAID_SEASON = "22222222-2222-4222-8222-222222222222";
const PAID_TEAM = "33333333-3333-4333-8333-333333333333";
const PAID_ORDER = "44444444-4444-4444-8444-444444444444";
const FLEX_ORDER = "55555555-5555-4555-8555-555555555555";
const CLEAN_LEAGUE = "66666666-6666-4666-8666-666666666666";
const CLEAN_SEASON = "77777777-7777-4777-8777-777777777777";
const PENDING_ORDER = "88888888-8888-4888-8888-888888888889";
const PENDING_ENTITLEMENT = "99999999-9999-4999-8999-999999999998";
const PENDING_LEAGUE = "adadadad-adad-4dad-8dad-adadadadadad";
const PENDING_SEASON = "aeaeaeae-aeae-4eae-8eae-aeaeaeaeaeae";
const LATE_ORDER = "afafafaf-afaf-4faf-8faf-afafafafafaf";
const LATE_ENTITLEMENT = "bcbcbcbc-bcbc-4cbc-8cbc-bcbcbcbcbcbc";
const ARCHIVE_LEAGUE = "cacabaca-caba-4cab-8cab-cacabacacaba";
const ARCHIVE_SEASON = "dadadada-dada-4dad-8dad-dadadadadada";
const AUDIT_FAIL_LEAGUE = "abababab-abab-4bab-8bab-abababababab";
const AUDIT_FAIL_SEASON = "acacacac-acac-4cac-8cac-acacacacacac";
const LIVE_LEAGUE = "bdbdbdbd-bdbd-4dbd-8dbd-bdbdbdbdbdbd";
const LIVE_SEASON = "bebebebe-bebe-4ebe-8ebe-bebebebebebe";
const PUBLIC_USER = "c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1";
const PROJECTION_USER = "c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c0";
const FLEX_VISIBLE_LEAGUE = "c2c2c2c2-c2c2-42c2-82c2-c2c2c2c2c2c2";
const FLEX_HIDDEN_LEAGUE = "c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3";
const FLEX_ARCHIVED_LEAGUE = "c4c4c4c4-c4c4-44c4-84c4-c4c4c4c4c4c4";
const FLEX_SEASON_HIDDEN_LEAGUE = "c5c5c5c5-c5c5-45c5-85c5-c5c5c5c5c5c5";
const FLEX_SEASON_ARCHIVED_LEAGUE = "c6c6c6c6-c6c6-46c6-86c6-c6c6c6c6c6c6";
const SEASON_DELETE_LEAGUE = "e1e1e1e1-e1e1-41e1-81e1-e1e1e1e1e1e1";
const SEASON_DELETE_SEASON = "e2e2e2e2-e2e2-42e2-82e2-e2e2e2e2e2e2";
const SEASON_CLEAN_LEAGUE = "e3e3e3e3-e3e3-43e3-83e3-e3e3e3e3e3e3";
const SEASON_CLEAN_SEASON = "e4e4e4e4-e4e4-44e4-84e4-e4e4e4e4e4e4";
const SEASON_AUDIT_LEAGUE = "e5e5e5e5-e5e5-45e5-85e5-e5e5e5e5e5e5";
const SEASON_AUDIT_SEASON = "e6e6e6e6-e6e6-46e6-86e6-e6e6e6e6e6e6";
const HISTORY_CLUB = "f6f6f6f6-f6f6-46f6-86f6-f6f6f6f6f6f6";
const HISTORY_LEAGUE = "f7f7f7f7-f7f7-47f7-87f7-f7f7f7f7f7f7";
const HISTORY_SEASON = "f8f8f8f8-f8f8-48f8-88f8-f8f8f8f8f8f8";
const HISTORY_HONOUR = "f9f9f9f9-f9f9-49f9-89f9-f9f9f9f9f9f9";
const HISTORY_SNAPSHOT = "fafafafa-fafa-4afa-8afa-fafafafafafa";
const HISTORY_ACCEPTANCE = "fbfbfbfb-fbfb-4bfb-8bfb-fbfbfbfbfbfb";
const HISTORY_RATING = "fcfcfcfc-fcfc-4cfc-8cfc-fcfcfcfcfcfc";
const PRICE_LEAGUE = "fdfdfdfd-fdfd-4dfd-8dfd-fdfdfdfdfdfd";
const PRICE_SEASON = "fefefefe-fefe-4efe-8efe-fefefefefefe";
const PRICE_TEAM_PAID = "0b0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b0b";
const PRICE_TEAM_PENDING = "0c0c0c0c-0c0c-40c0-80c0-0c0c0c0c0c0c";
const PRICE_ORDER_PAID = "0d0d0d0d-0d0d-40d0-80d0-0d0d0d0d0d0d";
const PRICE_ORDER_PENDING = "0e0e0e0e-0e0e-40e0-80e0-0e0e0e0e0e0e";
const PRICE_ENT_PAID = "0f0f0f0f-0f0f-40f0-80f0-0f0f0f0f0f0f";
const PRICE_ENT_PENDING = "1a1a1a1a-1a1a-41a1-81a1-1a1a1a1a1a1a";
const PRICE_PAYMENT = "1b1b1b1b-1b1b-41b1-81b1-1b1b1b1b1b1b";

// Shared fixture schema (mirrors the live tables these migrations touch).
const BASE_SCHEMA = `
    DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE SCHEMA auth;
    CREATE TYPE public.league_status AS ENUM ('draft','open','active','completed');
    CREATE TYPE public.league_season_status AS ENUM ('draft','open','active','completed');
    CREATE TYPE public.competition_review_status AS ENUM ('pending_review','approved','rejected');
    CREATE TYPE public.app_role AS ENUM ('admin');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'service_role')::text
    $$;
    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
      RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;

    CREATE TABLE public.leagues (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, status public.league_status NOT NULL DEFAULT 'draft',
      slug text UNIQUE, sport text, format text, sport_config jsonb NOT NULL DEFAULT '{}'::jsonb, play_format text,
      review_status public.competition_review_status NOT NULL DEFAULT 'approved',
      organizer_id uuid, organizer_user_id uuid, club_id uuid, city text, region text,
      description text, logo_url text
    );
    CREATE TABLE public.league_seasons (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
      name text NOT NULL, status public.league_season_status NOT NULL DEFAULT 'draft',
      starts_at timestamptz, ends_at timestamptz, entry_fee_cents integer DEFAULT 0,
      currency text DEFAULT 'MYR', max_teams integer DEFAULT 32, code_of_conduct_md text
    );
    CREATE TABLE public.league_divisions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
      code text NOT NULL, name text NOT NULL, min_rating integer, max_rating integer, sort integer NOT NULL
    );
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, is_public boolean, display_name text, avatar_url text, display_tier text);
    CREATE TABLE public.clubs (id uuid PRIMARY KEY, is_public boolean, suspended boolean, name text, logo_url text, listing_kind text);
    CREATE TABLE public.flex_players (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
      user_id uuid NOT NULL, division_id uuid, rating numeric, rating_deviation numeric,
      status text NOT NULL DEFAULT 'active', joined_at timestamptz NOT NULL DEFAULT now(), club_id uuid
    );
    GRANT INSERT, SELECT ON public.flex_players TO authenticated, service_role;
    CREATE TABLE public.flex_rating_history (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, season_id uuid NOT NULL,
      rating_after numeric NOT NULL, computed_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE public.leagues ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.league_seasons ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "leagues public read approved" ON public.leagues FOR SELECT
      USING (review_status = 'approved' AND status <> 'draft'::public.league_status);
    CREATE POLICY "leagues organizer read own" ON public.leagues FOR SELECT TO authenticated
      USING (organizer_user_id = auth.uid() OR organizer_id = auth.uid());
    CREATE POLICY "leagues admin read all" ON public.leagues FOR SELECT TO authenticated
      USING (public.has_role(auth.uid(), 'admin'::public.app_role));
    CREATE POLICY "seasons readable by signed in" ON public.league_seasons FOR SELECT TO authenticated
      USING (true);
    CREATE POLICY "seasons public read" ON public.league_seasons FOR SELECT TO anon
      USING (status <> 'draft'::public.league_season_status);
    CREATE POLICY "seasons organizer manages" ON public.league_seasons FOR ALL TO authenticated
      USING (EXISTS (
        SELECT 1 FROM public.leagues l WHERE l.id = league_id
          AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role))
      ));
    GRANT SELECT ON public.leagues, public.league_seasons TO anon, authenticated;

    CREATE TYPE public.order_status AS ENUM ('pending','paid','shipped','delivered','cancelled','refunded','packed','pending_review','failed','abandoned','refund_requested');
    CREATE TYPE public.payment_status AS ENUM ('pending','succeeded','failed','refunded','pending_review');
    CREATE TABLE public.orders (id uuid PRIMARY KEY, status public.order_status NOT NULL, total_cents integer NOT NULL DEFAULT 0);
    CREATE TABLE public.payments (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.orders(id), status public.payment_status NOT NULL
    );
    CREATE TABLE public.order_entitlements (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.orders(id),
      kind text NOT NULL, target_id uuid NOT NULL, state text NOT NULL DEFAULT 'pending',
      competition_league_id uuid, competition_season_id uuid, user_id uuid
    );
    CREATE TABLE public.league_teams (
      id uuid PRIMARY KEY, season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
      amount_cents integer NOT NULL DEFAULT 0, status text NOT NULL
    );
    CREATE TABLE public.league_fixtures (
      id uuid PRIMARY KEY, season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
      status text NOT NULL, home_score integer, away_score integer
    );
    CREATE TABLE public.flex_matches (
      id uuid PRIMARY KEY, season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
      status text NOT NULL
    );
    CREATE TABLE public.flex_match_results (id uuid PRIMARY KEY, match_id uuid NOT NULL, status text NOT NULL);
    CREATE TABLE public.admin_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL,
      action text NOT NULL, resource_type text NOT NULL, resource_id text,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.honours_ledger (
      id uuid PRIMARY KEY, user_id uuid NOT NULL, delta integer NOT NULL,
      reason text NOT NULL, ref_type text NOT NULL, ref_id uuid NOT NULL
    );
    CREATE TABLE public.club_honours (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
      kind text NOT NULL, ref_type text NOT NULL, ref_id uuid NULL,
      season_id uuid NULL REFERENCES public.league_seasons(id) ON DELETE SET NULL,
      awarded_at timestamptz NOT NULL DEFAULT now(), metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    );
    CREATE TABLE public.league_standings_snapshot (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
      taken_at timestamptz NOT NULL DEFAULT now(), reason text NOT NULL,
      rows jsonb NOT NULL DEFAULT '[]'::jsonb
    );
    CREATE TABLE public.league_conduct_acceptances (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
      season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
      version_hash text NOT NULL, accepted_at timestamptz NOT NULL DEFAULT now()
    );
`;

let db: PGlite;

async function scalar(sql: string, params: unknown[] = []): Promise<unknown> {
  const res = await db.query(sql, params);
  return Object.values((res.rows[0] ?? {}) as Record<string, unknown>)[0];
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE_SCHEMA);
  await db.exec(STATUS_MIGRATION);
  await db.exec(LIFECYCLE_MIGRATION);
  await db.exec(CORRECTION_MIGRATION);
  await db.exec(`
    INSERT INTO public.leagues (id,name,slug,sport,format,status,organizer_id,organizer_user_id) VALUES
      ('${LEAGUE}','Paid history','paid-history','tennis','team','open','${OWNER}','${OWNER}'),
      ('${CLEAN_LEAGUE}','Clean draft','clean-draft','tennis','team','draft','${OWNER}','${OWNER}'),
      ('${AUDIT_FAIL_LEAGUE}','Audit failure','audit-fail','tennis','team','open','${OWNER}','${OWNER}'),
      ('${PENDING_LEAGUE}','Pending checkout','pending-checkout','tennis','flex_singles','open','${OWNER}','${OWNER}'),
      ('${ARCHIVE_LEAGUE}','Archive actions','archive-actions','tennis','team','open','${OWNER}','${OWNER}'),
      ('${SEASON_DELETE_LEAGUE}','Season delete blockers','season-delete-blockers','tennis','team','open','${OWNER}','${OWNER}'),
      ('${SEASON_CLEAN_LEAGUE}','Season delete clean','season-delete-clean','tennis','team','open','${OWNER}','${OWNER}'),
      ('${SEASON_AUDIT_LEAGUE}','Season delete audit','season-delete-audit','tennis','team','open','${OWNER}','${OWNER}');
    INSERT INTO public.league_seasons (id,league_id,name,status,registration_open) VALUES
      ('${PAID_SEASON}','${LEAGUE}','Paid season','open',true),
      ('${CLEAN_SEASON}','${CLEAN_LEAGUE}','Unused season','draft',false),
      ('${AUDIT_FAIL_SEASON}','${AUDIT_FAIL_LEAGUE}','Unused season','completed',false),
      ('${PENDING_SEASON}','${PENDING_LEAGUE}','Checkout pending','open',true),
      ('${ARCHIVE_SEASON}','${ARCHIVE_LEAGUE}','Archive season','open',true),
      ('${SEASON_DELETE_SEASON}','${SEASON_DELETE_LEAGUE}','Season with blockers','open',true),
      ('${SEASON_CLEAN_SEASON}','${SEASON_CLEAN_LEAGUE}','Unused season','draft',false),
      ('${SEASON_AUDIT_SEASON}','${SEASON_AUDIT_LEAGUE}','Audit season','draft',false);
    INSERT INTO public.leagues (id,name,slug,sport,format,status,organizer_id,organizer_user_id) VALUES
      ('${LIVE_LEAGUE}','Live entries and schedule','live-entries','tennis','team','open','${OWNER}','${OWNER}'),
      ('${FLEX_VISIBLE_LEAGUE}','Visible Flex','flex-visible','tennis','flex_singles','open','${OWNER}','${OWNER}'),
      ('${FLEX_HIDDEN_LEAGUE}','Hidden Flex','flex-hidden','tennis','flex_singles','open','${OWNER}','${OWNER}'),
      ('${FLEX_ARCHIVED_LEAGUE}','Archived Flex','flex-archived','tennis','flex_singles','open','${OWNER}','${OWNER}'),
      ('${FLEX_SEASON_HIDDEN_LEAGUE}','Season hidden Flex','flex-season-hidden','tennis','flex_singles','open','${OWNER}','${OWNER}'),
      ('${FLEX_SEASON_ARCHIVED_LEAGUE}','Season archived Flex','flex-season-archived','tennis','flex_singles','open','${OWNER}','${OWNER}');
    INSERT INTO public.league_seasons (id,league_id,name,status,registration_open) VALUES
      ('${LIVE_SEASON}','${LIVE_LEAGUE}','Live season','open',true),
      ('c7c7c7c7-c7c7-47c7-87c7-c7c7c7c7c7c7','${FLEX_VISIBLE_LEAGUE}','Visible season','open',true),
      ('c8c8c8c8-c8c8-48c8-88c8-c8c8c8c8c8c8','${FLEX_HIDDEN_LEAGUE}','Hidden parent season','open',true),
      ('c9c9c9c9-c9c9-49c9-89c9-c9c9c9c9c9c9','${FLEX_ARCHIVED_LEAGUE}','Archived parent season','open',true),
      ('cacacaca-caca-4aca-8aca-cacacacacaca','${FLEX_SEASON_HIDDEN_LEAGUE}','Hidden season','open',true),
      ('cbcbcbcb-cbcb-4bcb-8bcb-cbcbcbcbcbcb','${FLEX_SEASON_ARCHIVED_LEAGUE}','Archived season','open',true);
    INSERT INTO public.honours_ledger (id,user_id,delta,reason,ref_type,ref_id) VALUES
      ('baaaaaaa-baaa-4aaa-8aaa-baaaaaaaaaaa','bbaaaaaa-bbaa-4baa-8baa-bbaaaaaaaaaa',25,'flex_honours','season','${AUDIT_FAIL_SEASON}');
    INSERT INTO public.league_teams (id,season_id,amount_cents,status)
      VALUES ('${PAID_TEAM}','${PAID_SEASON}',3000,'confirmed'),
        ('99999999-1111-4111-8111-111111111111','${PAID_SEASON}',3000,'withdrawn');
    INSERT INTO public.orders (id,status) VALUES
      ('${PAID_ORDER}','paid'),('${FLEX_ORDER}','refunded'),('${PENDING_ORDER}','pending');
    INSERT INTO public.payments (id,order_id,status) VALUES
      ('88888888-8888-4888-8888-888888888888','${PAID_ORDER}','succeeded');
    INSERT INTO public.order_entitlements (id,order_id,kind,target_id,state) VALUES
      ('99999999-9999-4999-8999-999999999999','${PAID_ORDER}','league_entry','${PAID_TEAM}','fulfilled'),
      ('99999999-2222-4222-8222-222222222222','${PAID_ORDER}','league_entry','99999999-1111-4111-8111-111111111111','fulfilled'),
      ('aaaaaaaa-1111-4111-8111-111111111111','${FLEX_ORDER}','flex_entry','${PAID_SEASON}','fulfilled'),
      ('${PENDING_ENTITLEMENT}','${PENDING_ORDER}','flex_entry','${PENDING_SEASON}','pending');
    INSERT INTO public.league_fixtures (id,season_id,status,home_score,away_score) VALUES
      ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','${PAID_SEASON}','played',2,1);
    INSERT INTO public.flex_matches (id,season_id,status) VALUES
      ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','${PAID_SEASON}','attended'),
      ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','${PAID_SEASON}','void');
    INSERT INTO public.clubs (id,is_public,suspended,name,listing_kind) VALUES
      ('${HISTORY_CLUB}',true,false,'History club','club');
    INSERT INTO public.leagues (id,name,slug,sport,format,status,organizer_id,organizer_user_id) VALUES
      ('${HISTORY_LEAGUE}','History league','history-league','tennis','team','draft','${OWNER}','${OWNER}');
    INSERT INTO public.league_seasons (id,league_id,name,status,registration_open) VALUES
      ('${HISTORY_SEASON}','${HISTORY_LEAGUE}','History season','completed',false);
    INSERT INTO public.club_honours (id,club_id,kind,ref_type,ref_id,season_id) VALUES
      ('${HISTORY_HONOUR}','${HISTORY_CLUB}','champion','season','${HISTORY_SEASON}','${HISTORY_SEASON}');
    INSERT INTO public.league_standings_snapshot (id,season_id,reason) VALUES
      ('${HISTORY_SNAPSHOT}','${HISTORY_SEASON}','final');
    INSERT INTO public.league_conduct_acceptances (id,user_id,season_id,version_hash) VALUES
      ('${HISTORY_ACCEPTANCE}','${PUBLIC_USER}','${HISTORY_SEASON}','legacy');
    INSERT INTO public.flex_rating_history (id,user_id,season_id,rating_after) VALUES
      ('${HISTORY_RATING}','${PUBLIC_USER}','${HISTORY_SEASON}',1500);
    INSERT INTO public.leagues (id,name,slug,sport,format,status,organizer_id,organizer_user_id) VALUES
      ('${PRICE_LEAGUE}','Price league','price-league','tennis','team','open','${OWNER}','${OWNER}');
    INSERT INTO public.league_seasons (id,league_id,name,status,registration_open,entry_fee_cents) VALUES
      ('${PRICE_SEASON}','${PRICE_LEAGUE}','Price season','open',true,3000);
    INSERT INTO public.league_teams (id,season_id,amount_cents,status) VALUES
      ('${PRICE_TEAM_PAID}','${PRICE_SEASON}',3000,'confirmed'),
      ('${PRICE_TEAM_PENDING}','${PRICE_SEASON}',3000,'pending_payment');
    INSERT INTO public.orders (id,status,total_cents) VALUES
      ('${PRICE_ORDER_PAID}','paid',3000),('${PRICE_ORDER_PENDING}','pending',3000);
    INSERT INTO public.payments (id,order_id,status) VALUES
      ('${PRICE_PAYMENT}','${PRICE_ORDER_PAID}','succeeded');
    INSERT INTO public.order_entitlements (id,order_id,kind,target_id,state,competition_league_id,competition_season_id) VALUES
      ('${PRICE_ENT_PAID}','${PRICE_ORDER_PAID}','league_entry','${PRICE_TEAM_PAID}','fulfilled','${PRICE_LEAGUE}','${PRICE_SEASON}'),
      ('${PRICE_ENT_PENDING}','${PRICE_ORDER_PENDING}','league_entry','${PRICE_TEAM_PENDING}','pending','${PRICE_LEAGUE}','${PRICE_SEASON}');
  `);
});

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec("RESET ROLE; SELECT set_config('request.jwt.claim.role','service_role',false);");
});

describe("league lifecycle archive schema and public visibility", () => {
  it("accepts archived status and keeps hidden/archived records out of anon and non-owner reads", async () => {
    await db.exec(`
      INSERT INTO public.leagues (id,name,status,organizer_id,organizer_user_id,is_hidden) VALUES
        ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Archived','archived','${OWNER}','${OWNER}',false),
        ('ffffffff-ffff-4fff-8fff-ffffffffffff','Hidden','open','${OWNER}','${OWNER}',true);
      INSERT INTO public.league_seasons (id,league_id,name,status,is_hidden) VALUES
        ('12121212-1212-4212-8212-121212121212','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Archived season','archived',false),
        ('13131313-1313-4313-8313-131313131313','ffffffff-ffff-4fff-8fff-ffffffffffff','Hidden season','open',true);
      SET ROLE anon;
    `);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id IN ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','ffffffff-ffff-4fff-8fff-ffffffffffff')`)).toBe(0);
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE id IN ('12121212-1212-4212-8212-121212121212','13131313-1313-4313-8313-131313131313')`)).toBe(0);
    await db.exec(`RESET ROLE; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${NON_OWNER}',false);`);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id IN ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','ffffffff-ffff-4fff-8fff-ffffffffffff')`)).toBe(0);
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE id IN ('12121212-1212-4212-8212-121212121212','13131313-1313-4313-8313-131313131313')`)).toBe(0);
    await db.exec(`RESET ROLE; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${OWNER}',false);`);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id IN ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','ffffffff-ffff-4fff-8fff-ffffffffffff')`)).toBe(2);
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE id IN ('12121212-1212-4212-8212-121212121212','13131313-1313-4313-8313-131313131313')`)).toBe(2);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id='${LEAGUE}'`)).toBe(1);
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE id='${CLEAN_SEASON}'`)).toBe(1);
    await db.exec("RESET ROLE;");
  });

  it("re-applies all forward-only migrations without changing the enum or policy shape", async () => {
    await expect(db.exec(STATUS_MIGRATION)).resolves.toBeDefined();
    await expect(db.exec(LIFECYCLE_MIGRATION)).resolves.toBeDefined();
    await expect(db.exec(CORRECTION_MIGRATION)).resolves.toBeDefined();
    expect(await scalar(`SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typname='league_status' AND enumlabel='archived'`)).toBe("archived");
  });
});

describe("guarded delete count authority", () => {
  it("pins child-row locks before the final count so result/payment writes serialize with delete", () => {
    const start = LIFECYCLE_MIGRATION.indexOf("CREATE OR REPLACE FUNCTION public.delete_league_if_unused(");
    const end = LIFECYCLE_MIGRATION.indexOf("REVOKE ALL ON FUNCTION public.delete_league_if_unused", start);
    const body = LIFECYCLE_MIGRATION.slice(start, end);
    const finalCount = body.indexOf("v_counts := public.league_delete_counts(p_league_id)");
    expect(finalCount).toBeGreaterThan(0);
    for (const table of ["league_teams", "flex_players", "league_fixtures", "flex_matches", "flex_match_results", "order_entitlements", "orders", "payments"]) {
      const lockAt = body.indexOf(`FROM public.${table}`);
      expect(lockAt, `${table} lock query exists`).toBeGreaterThan(0);
      expect(lockAt, `${table} is locked before recount`).toBeLessThan(finalCount);
    }
    const createStart = LIFECYCLE_MIGRATION.indexOf("CREATE OR REPLACE FUNCTION public.create_season_with_lifecycle_audit(");
    const createEnd = LIFECYCLE_MIGRATION.indexOf("REVOKE ALL ON FUNCTION public.create_season_with_lifecycle_audit", createStart);
    const createBody = LIFECYCLE_MIGRATION.slice(createStart, createEnd);
    expect(createBody.indexOf("FROM public.leagues WHERE id = p_league_id FOR UPDATE")).toBeGreaterThan(0);
    expect(createBody.indexOf("FOR UPDATE")).toBeLessThan(createBody.indexOf("INSERT INTO public.league_seasons"));
    expect(createBody).toContain("v_league.status::text = 'archived'");
  });

  it("creates Team/Flex leagues and their seasons through the same audited SQL insert paths", async () => {
    const teamLeague = (await db.query<{ result: { ok: boolean; league: { id: string; format: string } } }>(
      `SELECT public.create_league_with_lifecycle_audit($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11) AS result`,
      ["Team created", "team-created", "tennis", "team", "KL", "Klang Valley", "description", null, OWNER, { scoring: "games" }, "11v11"],
    )).rows[0].result;
    expect(teamLeague).toMatchObject({ ok: true, league: { format: "team", status: "draft" } });
    const flexLeague = (await db.query<{ result: { ok: boolean; league: { id: string; format: string } } }>(
      `SELECT public.create_league_with_lifecycle_audit($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11) AS result`,
      ["Flex created", "flex-created", "tennis", "flex_doubles", null, null, null, null, OWNER, null, null],
    )).rows[0].result;
    expect(flexLeague).toMatchObject({ ok: true, league: { format: "flex_doubles", status: "draft" } });
    expect(await scalar(`SELECT count(*) FROM public.league_divisions WHERE league_id=$1::uuid`, [flexLeague.league.id])).toBe(5);

    for (const [leagueId, name, status, fee] of [
      [teamLeague.league.id, "Team season", "open", 0],
      [flexLeague.league.id, "Flex season", "draft", 3000],
    ] as const) {
      const created = (await db.query<{ result: { ok: boolean; season: { id: string; registration_open: boolean } } }>(
        `SELECT public.create_season_with_lifecycle_audit($1::uuid,$2,NULL,NULL,$3,'MYR',16,NULL,$4,$5::uuid) AS result`,
        [leagueId, name, fee, status, OWNER],
      )).rows[0].result;
      expect(created.ok).toBe(true);
      expect(created.season.registration_open).toBe(status === "open");
    }
    expect(await scalar(`SELECT count(*) FROM public.admin_audit_log WHERE action IN ('league.create','season.create')`)).toBe(4);
  });

  it("refuses season creation under an archived league", async () => {
    const archivedLeague = "d7d7d7d7-d7d7-47d7-87d7-d7d7d7d7d7d7";
    await db.exec(`INSERT INTO public.leagues (id,name,slug,sport,format,status,organizer_id,organizer_user_id)
      VALUES ('${archivedLeague}','Archived parent','archived-parent','tennis','team','archived','${OWNER}','${OWNER}')`);
    await expect(db.query(
      `SELECT public.create_season_with_lifecycle_audit($1::uuid,'Must refuse',NULL,NULL,0,'MYR',8,NULL,'open',$2::uuid)`,
      [archivedLeague, OWNER],
    )).rejects.toThrow(/LEAGUE_ARCHIVED/);
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE league_id=$1::uuid`, [archivedLeague])).toBe(0);
  });

  it("audits edits, hide/show, and archive actions while keeping status and pricing out of patches", async () => {
    const leagueEdit = (await db.query<{ result: { ok: boolean; after: { name: string } } }>(
      `SELECT public.manage_league_lifecycle('league.update','league',$1::uuid,$2::uuid,'{"name":"Edited league"}'::jsonb) AS result`,
      [PENDING_LEAGUE, OWNER],
    )).rows[0].result;
    expect(leagueEdit).toMatchObject({ ok: true, after: { name: "Edited league" } });
    const seasonEdit = (await db.query<{ result: { ok: boolean; after: { name: string; max_teams: number } } }>(
      `SELECT public.manage_league_lifecycle('season.update','season',$1::uuid,$2::uuid,'{"name":"Edited season","max_teams":16}'::jsonb) AS result`,
      [PENDING_SEASON, OWNER],
    )).rows[0].result;
    expect(seasonEdit).toMatchObject({ ok: true, after: { name: "Edited season", max_teams: 16 } });
    await expect(db.query(
      `SELECT public.manage_league_lifecycle('season.update','season',$1::uuid,$2::uuid,'{"status":"archived"}'::jsonb)`,
      [PENDING_SEASON, OWNER],
    )).rejects.toThrow(/LIFECYCLE_PATCH_FIELD_NOT_ALLOWED/);
    await expect(db.query(
      `SELECT public.manage_league_lifecycle('season.update','season',$1::uuid,$2::uuid,'{"entry_fee_cents":1}'::jsonb)`,
      [PENDING_SEASON, OWNER],
    )).rejects.toThrow(/LIFECYCLE_PATCH_FIELD_NOT_ALLOWED/);
    await expect(db.query(
      `SELECT public.manage_league_lifecycle('league.update','league',$1::uuid,$2::uuid,'{"format":"flex_singles"}'::jsonb)`,
      [PENDING_LEAGUE, OWNER],
    )).rejects.toThrow(/LIFECYCLE_PATCH_FIELD_NOT_ALLOWED/);
    for (const [action, targetType, targetId, field, expected] of [
      ["league.hide", "league", PENDING_LEAGUE, "is_hidden", true],
      ["league.show", "league", PENDING_LEAGUE, "is_hidden", false],
      ["season.hide", "season", PENDING_SEASON, "is_hidden", true],
      ["season.show", "season", PENDING_SEASON, "is_hidden", false],
      ["season.archive", "season", ARCHIVE_SEASON, "status", "archived"],
      ["league.archive", "league", ARCHIVE_LEAGUE, "status", "archived"],
    ] as const) {
      const result = (await db.query<{ result: { ok: boolean; after: Record<string, unknown> } }>(
        `SELECT public.manage_league_lifecycle($1,$2,$3::uuid,$4::uuid) AS result`,
        [action, targetType, targetId, OWNER],
      )).rows[0].result;
      expect(result.ok).toBe(true);
      expect(result.after[field]).toBe(expected);
    }
    await expect(db.query(
      `SELECT public.manage_league_lifecycle('season.registration.open','season',$1::uuid,$2::uuid)`,
      [ARCHIVE_SEASON, OWNER],
    )).rejects.toThrow(/REGISTRATION_CANNOT_OPEN_FOR_SEASON_STATE/);
    expect(await scalar(`SELECT count(*) FROM public.admin_audit_log WHERE resource_id=$1`, [PENDING_LEAGUE])).toBe(3);
  });

  it("closes and opens registration without changing season state, and reopens only with a reason", async () => {
    const closed = (await db.query<{ result: { ok: boolean; after: { status: string; registration_open: boolean } } }>(
      `SELECT public.manage_league_lifecycle('season.registration.close','season',$1::uuid,$2::uuid) AS result`,
      [PENDING_SEASON, OWNER],
    )).rows[0].result;
    expect(closed).toMatchObject({ ok: true, after: { status: "open", registration_open: false } });
    const opened = (await db.query<{ result: { ok: boolean; after: { status: string; registration_open: boolean } } }>(
      `SELECT public.manage_league_lifecycle('season.registration.open','season',$1::uuid,$2::uuid) AS result`,
      [PENDING_SEASON, OWNER],
    )).rows[0].result;
    expect(opened).toMatchObject({ ok: true, after: { status: "open", registration_open: true } });
    await expect(db.query(
      `SELECT public.manage_league_lifecycle('season.reopen','season',$1::uuid,$2::uuid,'{}'::jsonb,'short')`,
      [AUDIT_FAIL_SEASON, OWNER],
    )).rejects.toThrow(/REOPEN_REASON_REQUIRED/);
    const honoursBefore = await scalar(`SELECT count(*) FROM public.honours_ledger WHERE ref_id=$1::uuid`, [AUDIT_FAIL_SEASON]);
    const reopened = (await db.query<{ result: { ok: boolean; after: { status: string; registration_open: boolean } } }>(
      `SELECT public.manage_league_lifecycle('season.reopen','season',$1::uuid,$2::uuid,'{}'::jsonb,'Reopen after schedule review') AS result`,
      [AUDIT_FAIL_SEASON, OWNER],
    )).rows[0].result;
    expect(reopened).toMatchObject({ ok: true, after: { status: "open", registration_open: true } });
    expect(await scalar(`SELECT count(*) FROM public.honours_ledger WHERE ref_id=$1::uuid`, [AUDIT_FAIL_SEASON])).toBe(honoursBefore);
    expect(await scalar(`SELECT count(*) FROM public.admin_audit_log WHERE action='season.reopen' AND resource_id=$1`, [AUDIT_FAIL_SEASON])).toBe(1);
  });

  it("refuses season reopen when the season or its league is hidden, archived, or draft", async () => {
    const auditsBefore = await scalar(`SELECT count(*) FROM public.admin_audit_log WHERE action='season.reopen' AND resource_id=$1`, [AUDIT_FAIL_SEASON]);
    await db.exec(`
      UPDATE public.league_seasons SET status='completed',is_hidden=false WHERE id='${AUDIT_FAIL_SEASON}';
      UPDATE public.leagues SET status='draft',is_hidden=false WHERE id='${AUDIT_FAIL_LEAGUE}';
    `);
    const reopen = () => db.query(
      `SELECT public.manage_league_lifecycle('season.reopen','season',$1::uuid,$2::uuid,'{}'::jsonb,'Reopen after review')`,
      [AUDIT_FAIL_SEASON, OWNER],
    );
    await expect(reopen()).rejects.toThrow(/SEASON_REOPEN_BLOCKED_BY_LEAGUE_VISIBILITY/);
    await db.query(`UPDATE public.leagues SET status='archived' WHERE id=$1::uuid`, [AUDIT_FAIL_LEAGUE]);
    await expect(reopen()).rejects.toThrow(/SEASON_REOPEN_BLOCKED_BY_LEAGUE_VISIBILITY/);
    await db.query(`UPDATE public.leagues SET status='open',is_hidden=true WHERE id=$1::uuid`, [AUDIT_FAIL_LEAGUE]);
    await expect(reopen()).rejects.toThrow(/SEASON_REOPEN_BLOCKED_BY_LEAGUE_VISIBILITY/);
    await db.query(`UPDATE public.leagues SET is_hidden=false WHERE id=$1::uuid`, [AUDIT_FAIL_LEAGUE]);
    await db.query(`UPDATE public.league_seasons SET is_hidden=true WHERE id=$1::uuid`, [AUDIT_FAIL_SEASON]);
    await expect(reopen()).rejects.toThrow(/SEASON_REOPEN_BLOCKED_BY_LEAGUE_VISIBILITY/);
    expect(await scalar(`SELECT status::text FROM public.league_seasons WHERE id=$1::uuid`, [AUDIT_FAIL_SEASON])).toBe("completed");
    expect(await scalar(`SELECT count(*) FROM public.admin_audit_log WHERE action='season.reopen' AND resource_id=$1`, [AUDIT_FAIL_SEASON])).toBe(auditsBefore);
  });

  it("returns RECORD_CHANGED_REPREVIEW when any editable league/season field changed after preview", async () => {
    const originalLeagueName = await scalar(`SELECT name FROM public.leagues WHERE id=$1::uuid`, [PENDING_LEAGUE]);
    const league = (await db.query<{ state: Record<string, unknown> }>(
      `SELECT jsonb_build_object('id',id::text,'name',name,'status',status::text,'is_hidden',is_hidden,
        'review_status',review_status::text,'slug',slug,'sport',sport,'format',format,'city',city,'region',region,
        'description',description,'logo_url',logo_url) AS state FROM public.leagues WHERE id=$1::uuid`,
      [PENDING_LEAGUE],
    )).rows[0].state;
    await db.query(`UPDATE public.leagues SET description='changed after preview' WHERE id=$1::uuid`, [PENDING_LEAGUE]);
    const staleLeague = (await db.query<{ result: Record<string, unknown> }>(
      `SELECT public.manage_league_lifecycle('league.update','league',$1::uuid,$2::uuid,'{"name":"must not apply"}'::jsonb,NULL,$3::jsonb) AS result`,
      [PENDING_LEAGUE, OWNER, { row: league, parent: null }],
    )).rows[0].result;
    expect(staleLeague).toMatchObject({ ok: false, reason: "RECORD_CHANGED_REPREVIEW" });
    expect(await scalar(`SELECT name FROM public.leagues WHERE id=$1::uuid`, [PENDING_LEAGUE])).toBe(originalLeagueName);

    const originalSeasonName = await scalar(`SELECT name FROM public.league_seasons WHERE id=$1::uuid`, [PENDING_SEASON]);
    const season = (await db.query<{ state: Record<string, unknown> }>(
      `SELECT jsonb_build_object('id',id::text,'league_id',league_id::text,'name',name,'status',status::text,
        'is_hidden',is_hidden,'registration_open',registration_open,'starts_at',starts_at,'ends_at',ends_at,
        'max_teams',max_teams,'code_of_conduct_md',code_of_conduct_md) AS state
       FROM public.league_seasons WHERE id=$1::uuid`,
      [PENDING_SEASON],
    )).rows[0].state;
    const parent = (await db.query<{ state: Record<string, unknown> }>(
      `SELECT jsonb_build_object('id',id::text,'status',status::text,'is_hidden',is_hidden,
        'review_status',review_status::text,'slug',slug,'format',format) AS state
       FROM public.leagues WHERE id=$1::uuid`,
      [PENDING_LEAGUE],
    )).rows[0].state;
    await db.query(`UPDATE public.league_seasons SET code_of_conduct_md='changed after preview' WHERE id=$1::uuid`, [PENDING_SEASON]);
    const staleSeason = (await db.query<{ result: Record<string, unknown> }>(
      `SELECT public.manage_league_lifecycle('season.update','season',$1::uuid,$2::uuid,'{"name":"must not apply"}'::jsonb,NULL,$3::jsonb) AS result`,
      [PENDING_SEASON, OWNER, { row: season, parent }],
    )).rows[0].result;
    expect(staleSeason).toMatchObject({ ok: false, reason: "RECORD_CHANGED_REPREVIEW" });
    expect(await scalar(`SELECT name FROM public.league_seasons WHERE id=$1::uuid`, [PENDING_SEASON])).toBe(originalSeasonName);
  });

  it("blocks season deletion when paid/pending entries, entrants, played history, or scheduled work exist", async () => {
    await db.exec(`
      INSERT INTO public.league_teams (id,season_id,amount_cents,status)
        VALUES ('e7e7e7e7-e7e7-47e7-87e7-e7e7e7e7e7e7','${SEASON_DELETE_SEASON}',0,'confirmed');
      INSERT INTO public.flex_players (id,season_id,user_id,status)
        VALUES ('e8e8e8e8-e8e8-48e8-88e8-e8e8e8e8e8e8','${SEASON_DELETE_SEASON}','${PUBLIC_USER}','active');
      INSERT INTO public.league_fixtures (id,season_id,status,home_score,away_score) VALUES
        ('e9e9e9e9-e9e9-49e9-89e9-e9e9e9e9e9e9','${SEASON_DELETE_SEASON}','scheduled',NULL,NULL),
        ('eaeaeaea-eaea-4aea-8aea-eaeaeaeaeaea','${SEASON_DELETE_SEASON}','played',2,0);
      INSERT INTO public.flex_matches (id,season_id,status) VALUES
        ('ebebebeb-ebeb-4beb-8beb-ebebebebebeb','${SEASON_DELETE_SEASON}','proposed'),
        ('ecececec-ecec-4cec-8cec-ecececececec','${SEASON_DELETE_SEASON}','attended');
      INSERT INTO public.flex_match_results (id,match_id,status)
        VALUES ('edededed-eded-4ded-8ded-edededededed','ecececec-ecec-4cec-8cec-ecececececec','confirmed');
      INSERT INTO public.orders (id,status) VALUES
        ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','paid'),('efefefef-efef-4fef-8fef-efefefefefef','pending');
      INSERT INTO public.payments (id,order_id,status) VALUES
        ('f0f0f0f0-f0f0-40f0-80f0-f0f0f0f0f0f0','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','succeeded');
      INSERT INTO public.order_entitlements (id,order_id,kind,target_id,state,competition_league_id,competition_season_id) VALUES
        ('f1f1f1f1-f1f1-41f1-81f1-f1f1f1f1f1f1','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','flex_entry','${SEASON_DELETE_SEASON}','fulfilled','${SEASON_DELETE_LEAGUE}','${SEASON_DELETE_SEASON}'),
        ('f2f2f2f2-f2f2-42f2-82f2-f2f2f2f2f2f2','efefefef-efef-4fef-8fef-efefefefefef','flex_entry','${SEASON_DELETE_SEASON}','pending','${SEASON_DELETE_LEAGUE}','${SEASON_DELETE_SEASON}');
    `);
    const counts = (await db.query<{ counts: Record<string, number> }>(
      `SELECT public.season_delete_counts($1::uuid) AS counts`, [SEASON_DELETE_SEASON],
    )).rows[0].counts;
    expect(counts).toMatchObject({
      paid_entry_count: 1, pending_entry_count: 1, active_team_entry_count: 1,
      active_flex_entry_count: 1, played_fixture_count: 1, scheduled_fixture_count: 1,
      played_flex_match_count: 1, open_flex_match_count: 1,
    });
    const result = (await db.query<{ result: { ok: boolean; reason: string } }>(
      `SELECT public.delete_season_if_unused($1::uuid,$2::uuid) AS result`, [SEASON_DELETE_SEASON, OWNER],
    )).rows[0].result;
    expect(result.ok).toBe(false);
    for (const blocker of [/paid entry/, /pending checkout/, /confirmed team entry/, /active Flex entry/, /played fixture/, /scheduled fixture/, /played Flex match/, /open Flex match/, /Archive/i]) {
      expect(result.reason).toMatch(blocker);
    }
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE id=$1::uuid`, [SEASON_DELETE_SEASON])).toBe(1);
  });

  it("deletes only an unused season and keeps its parent league", async () => {
    const result = (await db.query<{ result: { ok: boolean; deleted: boolean } }>(
      `SELECT public.delete_season_if_unused($1::uuid,$2::uuid) AS result`, [SEASON_CLEAN_SEASON, OWNER],
    )).rows[0].result;
    expect(result).toMatchObject({ ok: true, deleted: true });
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE id=$1::uuid`, [SEASON_CLEAN_SEASON])).toBe(0);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id=$1::uuid`, [SEASON_CLEAN_LEAGUE])).toBe(1);
    expect(await scalar(`SELECT count(*) FROM public.admin_audit_log WHERE action='season.delete' AND resource_id=$1`, [SEASON_CLEAN_SEASON])).toBe(1);
  });

  it("rolls back season deletion when its atomic audit write fails", async () => {
    await db.exec(`
      CREATE FUNCTION public.reject_season_delete_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'audit unavailable'; END $$;
      CREATE TRIGGER reject_season_delete_audit BEFORE INSERT ON public.admin_audit_log
        FOR EACH ROW WHEN (NEW.action='season.delete') EXECUTE FUNCTION public.reject_season_delete_audit();
    `);
    const result = (await db.query<{ result: { audit_failed: boolean; trace_id: string } }>(
      `SELECT public.delete_season_if_unused($1::uuid,$2::uuid) AS result`, [SEASON_AUDIT_SEASON, OWNER],
    )).rows[0].result;
    expect(result).toMatchObject({ audit_failed: true, message: "Could not record the audit. Nothing changed." });
    expect(result.trace_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE id=$1::uuid`, [SEASON_AUDIT_SEASON])).toBe(1);
    await db.exec(`DROP TRIGGER reject_season_delete_audit ON public.admin_audit_log; DROP FUNCTION public.reject_season_delete_audit();`);
  });

  it("keeps club honours and history records by refusing season and league deletion", async () => {
    const counts = (await db.query<{ counts: Record<string, number> }>(
      `SELECT public.season_delete_counts($1::uuid) AS counts`, [HISTORY_SEASON],
    )).rows[0].counts;
    expect(counts).toMatchObject({ honour_record_count: 1, history_record_count: 3 });
    const seasonResult = (await db.query<{ result: { ok: boolean; deleted: boolean; reason: string } }>(
      `SELECT public.delete_season_if_unused($1::uuid,$2::uuid) AS result`, [HISTORY_SEASON, OWNER],
    )).rows[0].result;
    expect(seasonResult).toMatchObject({ ok: false, deleted: false });
    expect(seasonResult.reason).toMatch(/1 club honour record/);
    expect(seasonResult.reason).toMatch(/3 history records/);
    expect(seasonResult.reason).toMatch(/Archive/i);
    expect(await scalar(`SELECT season_id::text FROM public.club_honours WHERE id=$1::uuid`, [HISTORY_HONOUR])).toBe(HISTORY_SEASON);
    expect(await scalar(`SELECT count(*) FROM public.league_standings_snapshot WHERE season_id=$1::uuid`, [HISTORY_SEASON])).toBe(1);
    expect(await scalar(`SELECT count(*) FROM public.league_conduct_acceptances WHERE season_id=$1::uuid`, [HISTORY_SEASON])).toBe(1);
    expect(await scalar(`SELECT count(*) FROM public.flex_rating_history WHERE season_id=$1::uuid`, [HISTORY_SEASON])).toBe(1);

    const leagueCounts = (await db.query<{ counts: Record<string, number> }>(
      `SELECT public.league_delete_counts($1::uuid) AS counts`, [HISTORY_LEAGUE],
    )).rows[0].counts;
    expect(leagueCounts).toMatchObject({ honour_record_count: 1, history_record_count: 3 });
    const leagueResult = (await db.query<{ result: { ok: boolean; deleted: boolean; reason: string } }>(
      `SELECT public.delete_league_if_unused($1::uuid,$2::uuid) AS result`, [HISTORY_LEAGUE, OWNER],
    )).rows[0].result;
    expect(leagueResult).toMatchObject({ ok: false, deleted: false });
    expect(leagueResult.reason).toMatch(/club honour record/);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id=$1::uuid`, [HISTORY_LEAGUE])).toBe(1);
  });

  it("changes the entry price for future payments only and keeps paid and pending amounts", async () => {
    expect(await scalar(`SELECT entry_fee_cents FROM public.league_seasons WHERE id=$1::uuid`, [PRICE_SEASON])).toBe(3000);
    const expected = (await db.query<{ expected: unknown }>(
      `SELECT jsonb_build_object('row', to_jsonb(s), 'parent', to_jsonb(l)) AS expected
         FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id WHERE s.id=$1::uuid`, [PRICE_SEASON],
    )).rows[0].expected;
    const result = (await db.query<{ result: { ok: boolean; target_type: string } }>(
      `SELECT public.manage_league_lifecycle('season.price.update','season',$1::uuid,$2::uuid,$3::jsonb,NULL,$4::jsonb) AS result`,
      [PRICE_SEASON, OWNER, JSON.stringify({ entry_fee_cents: 5000 }), JSON.stringify(expected)],
    )).rows[0].result;
    expect(result).toMatchObject({ ok: true, target_type: "season" });
    expect(await scalar(`SELECT entry_fee_cents FROM public.league_seasons WHERE id=$1::uuid`, [PRICE_SEASON])).toBe(5000);
    expect(await scalar(`SELECT amount_cents FROM public.league_teams WHERE id=$1::uuid`, [PRICE_TEAM_PAID])).toBe(3000);
    expect(await scalar(`SELECT amount_cents FROM public.league_teams WHERE id=$1::uuid`, [PRICE_TEAM_PENDING])).toBe(3000);
    expect(await scalar(`SELECT total_cents FROM public.orders WHERE id=$1::uuid`, [PRICE_ORDER_PAID])).toBe(3000);
    expect(await scalar(`SELECT total_cents FROM public.orders WHERE id=$1::uuid`, [PRICE_ORDER_PENDING])).toBe(3000);
    const audit = (await db.query<{ metadata: { before: { entry_fee_cents: number }; after: { entry_fee_cents: number } } }>(
      `SELECT metadata FROM public.admin_audit_log WHERE action='season.price.update' AND resource_id=$1`, [PRICE_SEASON],
    )).rows;
    expect(audit).toHaveLength(1);
    expect(audit[0].metadata.before.entry_fee_cents).toBe(3000);
    expect(audit[0].metadata.after.entry_fee_cents).toBe(5000);
  });

  it("refuses a price change made after the preview, and writes neither the price nor an audit row", async () => {
    const staleExpected = (await db.query<{ expected: unknown }>(
      `SELECT jsonb_build_object('row', jsonb_set(to_jsonb(s), '{entry_fee_cents}', '3000'::jsonb), 'parent', to_jsonb(l)) AS expected
         FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id WHERE s.id=$1::uuid`, [PRICE_SEASON],
    )).rows[0].expected;
    const result = (await db.query<{ result: { ok: boolean; reason: string } }>(
      `SELECT public.manage_league_lifecycle('season.price.update','season',$1::uuid,$2::uuid,$3::jsonb,NULL,$4::jsonb) AS result`,
      [PRICE_SEASON, OWNER, JSON.stringify({ entry_fee_cents: 9000 }), JSON.stringify(staleExpected)],
    )).rows[0].result;
    expect(result).toMatchObject({ ok: false, reason: "RECORD_CHANGED_REPREVIEW" });
    expect(await scalar(`SELECT entry_fee_cents FROM public.league_seasons WHERE id=$1::uuid`, [PRICE_SEASON])).toBe(5000);
    expect(await scalar(`SELECT count(*) FROM public.admin_audit_log WHERE action='season.price.update' AND resource_id=$1`, [PRICE_SEASON])).toBe(1);
  });

  it("refuses a negative or fractional price, a patch without the price, and a completed season, with no change", async () => {
    const call = (seasonId: string, patch: unknown) => db.query(
      `SELECT public.manage_league_lifecycle('season.price.update','season',$1::uuid,$2::uuid,$3::jsonb,NULL,NULL)`,
      [seasonId, OWNER, JSON.stringify(patch)],
    );
    await expect(call(PRICE_SEASON, { entry_fee_cents: -1 })).rejects.toThrow(/ENTRY_PRICE_INVALID/);
    await expect(call(PRICE_SEASON, { entry_fee_cents: 12.5 })).rejects.toThrow(/ENTRY_PRICE_INVALID/);
    await expect(call(PRICE_SEASON, { name: "Renamed" })).rejects.toThrow(/ENTRY_PRICE_INVALID/);
    await expect(call(AUDIT_FAIL_SEASON, { entry_fee_cents: 4000 })).rejects.toThrow(/PRICE_CHANGE_NOT_ALLOWED_FOR_COMPLETED_SEASON/);
    expect(await scalar(`SELECT entry_fee_cents FROM public.league_seasons WHERE id=$1::uuid`, [PRICE_SEASON])).toBe(5000);
    expect(await scalar(`SELECT entry_fee_cents FROM public.league_seasons WHERE id=$1::uuid`, [AUDIT_FAIL_SEASON])).toBe(0);
  });

  it("counts only verified paid league/flex entitlements and real played states", async () => {
    const result = (await db.query<{ counts: Record<string, number> }>(
      `SELECT public.league_delete_counts($1::uuid) AS counts`,
      [LEAGUE],
    )).rows[0].counts;
    expect(result).toMatchObject({
      season_count: 1,
      paid_entry_count: 3,
      played_fixture_count: 1,
      played_flex_match_count: 1,
      pending_entry_count: 0,
      active_team_entry_count: 1,
      active_flex_entry_count: 0,
      scheduled_fixture_count: 0,
      open_flex_match_count: 0,
    });
    await db.query(`DELETE FROM public.league_teams WHERE id=$1::uuid`, [PAID_TEAM]);
    const afterTeamRemoval = (await db.query<{ counts: Record<string, number> }>(
      `SELECT public.league_delete_counts($1::uuid) AS counts`,
      [LEAGUE],
    )).rows[0].counts;
    expect(afterTeamRemoval.paid_entry_count).toBe(3);
  });

  it("refuses deletion when paid or played history exists and leaves every row intact", async () => {
    const res = (await db.query<{ result: { ok: boolean; reason: string } }>(
      `SELECT public.delete_league_if_unused($1::uuid, $2::uuid) AS result`,
      [LEAGUE, OWNER],
    )).rows[0].result;
    expect(res.ok).toBe(false);
    expect(res.reason).toMatch(/paid|played/i);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id=$1::uuid`, [LEAGUE])).toBe(1);
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE id=$1::uuid`, [PAID_SEASON])).toBe(1);
  });

  it("blocks a pending checkout separately from paid entries so a later payment cannot orphan", async () => {
    const counts = (await db.query<{ counts: Record<string, number> }>(
      `SELECT public.league_delete_counts($1::uuid) AS counts`,
      [PENDING_LEAGUE],
    )).rows[0].counts;
    expect(counts).toMatchObject({ paid_entry_count: 0, pending_entry_count: 1 });
    const result = (await db.query<{ result: { ok: boolean; reason: string; counts: Record<string, number> } }>(
      `SELECT public.delete_league_if_unused($1::uuid, $2::uuid) AS result`,
      [PENDING_LEAGUE, OWNER],
    )).rows[0].result;
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/pending checkout/i);
    expect(result.reason).not.toMatch(/paid entry/i);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id=$1::uuid`, [CLEAN_LEAGUE])).toBe(1);
  });

  it("refuses cascades that would remove active entrants or scheduled/open matches", async () => {
    await db.exec(`
      INSERT INTO public.league_teams (id,season_id,amount_cents,status)
        VALUES ('cccc1111-1111-4111-8111-111111111111','${LIVE_SEASON}',0,'confirmed');
      INSERT INTO public.flex_players (id,season_id,user_id,status)
        VALUES ('cccc2222-2222-4222-8222-222222222222','${LIVE_SEASON}','${PUBLIC_USER}','active');
      INSERT INTO public.league_fixtures (id,season_id,status,home_score,away_score)
        VALUES ('cccc3333-3333-4333-8333-333333333333','${LIVE_SEASON}','scheduled',NULL,NULL);
      INSERT INTO public.flex_matches (id,season_id,status)
        VALUES ('cccc4444-4444-4444-8444-444444444444','${LIVE_SEASON}','proposed');
    `);
    const counts = (await db.query<{ counts: Record<string, number> }>(
      `SELECT public.league_delete_counts($1::uuid) AS counts`, [LIVE_LEAGUE],
    )).rows[0].counts;
    expect(counts).toMatchObject({
      active_team_entry_count: 1,
      active_flex_entry_count: 1,
      scheduled_fixture_count: 1,
      open_flex_match_count: 1,
    });
    const result = (await db.query<{ result: { ok: boolean; reason: string } }>(
      `SELECT public.delete_league_if_unused($1::uuid,$2::uuid) AS result`, [LIVE_LEAGUE, OWNER],
    )).rows[0].result;
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/confirmed team entry/);
    expect(result.reason).toMatch(/active Flex entry/);
    expect(result.reason).toMatch(/scheduled fixture/);
    expect(result.reason).toMatch(/open Flex match/);
    expect(await scalar(`SELECT count(*) FROM public.flex_players WHERE season_id=$1::uuid`, [LIVE_SEASON])).toBe(1);
  });

  it("locks Flex registration inserts and allows paid activation only from a settled binding", async () => {
    await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.role','authenticated',false); SELECT set_config('request.jwt.claim.sub','${PUBLIC_USER}',false);`);
    await expect(db.query(
      `INSERT INTO public.flex_players (season_id,user_id) VALUES ($1::uuid,$2::uuid)`,
      [CLEAN_SEASON, PUBLIC_USER],
    )).rejects.toThrow(/COMPETITION_REGISTRATION_CLOSED/);
    await db.query(
      `INSERT INTO public.flex_players (season_id,user_id) VALUES ($1::uuid,$2::uuid)`,
      [LIVE_SEASON, PUBLIC_USER],
    );
    await expect(db.query(
      `INSERT INTO public.flex_players (season_id,user_id) VALUES ($1::uuid,$2::uuid)`,
      ["d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1", PUBLIC_USER],
    )).rejects.toThrow(/season_not_found/);
    await db.exec("RESET ROLE; SELECT set_config('request.jwt.claim.role','service_role',false);");

    await db.exec(`
      INSERT INTO public.leagues (id,name,slug,sport,format,status,organizer_id,organizer_user_id)
        VALUES ('d2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2','Paid Flex','paid-flex','tennis','flex_singles','open','${OWNER}','${OWNER}');
      INSERT INTO public.league_seasons (id,league_id,name,status,entry_fee_cents,registration_open)
        VALUES ('d3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3','d2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2','Paid','open',3000,true);
      INSERT INTO public.orders (id,status) VALUES ('d4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4','paid');
      INSERT INTO public.payments (id,order_id,status) VALUES ('d5d5d5d5-d5d5-45d5-85d5-d5d5d5d5d5d5','d4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4','succeeded');
      INSERT INTO public.order_entitlements (id,order_id,kind,target_id,state,user_id)
        VALUES ('d6d6d6d6-d6d6-46d6-86d6-d6d6d6d6d6d6','d4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4','flex_entry','d3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3','pending','${PUBLIC_USER}');
      UPDATE public.order_entitlements SET state='fulfilled' WHERE id='d6d6d6d6-d6d6-46d6-86d6-d6d6d6d6d6d6';
      UPDATE public.league_seasons SET registration_open=false WHERE id='d3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3';
    `);
    await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.role','authenticated',false); SELECT set_config('request.jwt.claim.sub','${PUBLIC_USER}',false);`);
    await expect(db.query(
      `INSERT INTO public.flex_players (season_id,user_id) VALUES ($1::uuid,$2::uuid)`,
      ["d3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3", PUBLIC_USER],
    )).rejects.toThrow(/FLEX_ENTRY_PAYMENT_REQUIRED/);
    await db.exec("RESET ROLE; SELECT set_config('request.jwt.claim.role','service_role',false);");
    await db.query(
      `INSERT INTO public.flex_players (season_id,user_id) VALUES ($1::uuid,$2::uuid)`,
      ["d3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3", PUBLIC_USER],
    );
  });

  it("deletes a clean league atomically, including a never-used season", async () => {
    const res = (await db.query<{ result: { ok: boolean; deleted: boolean } }>(
      `SELECT public.delete_league_if_unused($1::uuid, $2::uuid) AS result`,
      [CLEAN_LEAGUE, OWNER],
    )).rows[0].result;
    expect(res).toMatchObject({ ok: true, deleted: true });
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id=$1::uuid`, [CLEAN_LEAGUE])).toBe(0);
    expect(await scalar(`SELECT count(*) FROM public.league_seasons WHERE id=$1::uuid`, [CLEAN_SEASON])).toBe(0);
    await db.query(`INSERT INTO public.orders (id,status) VALUES ($1::uuid,'pending')`, [LATE_ORDER]);
    await expect(db.query(
      `INSERT INTO public.order_entitlements (id,order_id,kind,target_id,state) VALUES ($1::uuid,$2::uuid,'flex_entry',$3::uuid,'pending')`,
      [LATE_ENTITLEMENT, LATE_ORDER, CLEAN_SEASON],
    )).rejects.toThrow(/COMPETITION_ENTRY_TARGET_NOT_FOUND/);
  });

  it("rolls deletion back when the required audit insert fails and writes audit on success", async () => {
    await db.exec(`
      CREATE FUNCTION public.reject_lifecycle_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'audit unavailable'; END $$;
      CREATE TRIGGER reject_lifecycle_audit BEFORE INSERT ON public.admin_audit_log
        FOR EACH ROW EXECUTE FUNCTION public.reject_lifecycle_audit();
    `);
    const failed = (await db.query<{ result: { audit_failed: boolean; trace_id: string; message: string } }>(
      `SELECT public.delete_league_if_unused($1::uuid, $2::uuid) AS result`,
      [AUDIT_FAIL_LEAGUE, OWNER],
    )).rows[0].result;
    expect(failed).toMatchObject({ audit_failed: true, message: "Could not record the audit. Nothing changed." });
    expect(failed.trace_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE id=$1::uuid`, [AUDIT_FAIL_LEAGUE])).toBe(1);
    await db.exec(`DROP TRIGGER reject_lifecycle_audit ON public.admin_audit_log; DROP FUNCTION public.reject_lifecycle_audit();`);
    const result = (await db.query<{ result: { ok: boolean; deleted: boolean } }>(
      `SELECT public.delete_league_if_unused($1::uuid, $2::uuid) AS result`,
      [AUDIT_FAIL_LEAGUE, OWNER],
    )).rows[0].result;
    expect(result).toMatchObject({ ok: true, deleted: true });
    expect(await scalar(`SELECT count(*) FROM public.admin_audit_log WHERE action='league.delete' AND resource_id=$1`, [AUDIT_FAIL_LEAGUE])).toBe(1);
  });

  it("returns audit_failed with a trace id and rolls back lifecycle edits and creates", async () => {
    const before = await scalar(`SELECT name FROM public.leagues WHERE id=$1::uuid`, [PENDING_LEAGUE]);
    await db.exec(`
      CREATE FUNCTION public.reject_lifecycle_mutation_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'audit unavailable'; END $$;
      CREATE TRIGGER reject_lifecycle_mutation_audit BEFORE INSERT ON public.admin_audit_log
        FOR EACH ROW EXECUTE FUNCTION public.reject_lifecycle_mutation_audit();
    `);
    const edited = (await db.query<{ result: { audit_failed: boolean; trace_id: string; message: string } }>(
      `SELECT public.manage_league_lifecycle('league.update','league',$1::uuid,$2::uuid,'{"name":"Must roll back"}'::jsonb) AS result`,
      [PENDING_LEAGUE, OWNER],
    )).rows[0].result;
    expect(edited).toMatchObject({ audit_failed: true, message: "Could not record the audit. Nothing changed." });
    expect(edited.trace_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(await scalar(`SELECT name FROM public.leagues WHERE id=$1::uuid`, [PENDING_LEAGUE])).toBe(before);

    const created = (await db.query<{ result: { audit_failed: boolean; trace_id: string; message: string } }>(
      `SELECT public.create_league_with_lifecycle_audit($1,$2,$3,$4,NULL,NULL,NULL,NULL,$5,NULL,NULL) AS result`,
      ["Audit fail", "audit-fail-create", "tennis", "team", OWNER],
    )).rows[0].result;
    expect(created).toMatchObject({ audit_failed: true, message: "Could not record the audit. Nothing changed." });
    expect(created.trace_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(await scalar(`SELECT count(*) FROM public.leagues WHERE slug='audit-fail-create'`)).toBe(0);
    await db.exec(`DROP TRIGGER reject_lifecycle_mutation_audit ON public.admin_audit_log; DROP FUNCTION public.reject_lifecycle_mutation_audit();`);
  });

  it("does not grant delete RPC execution to anon/authenticated/PUBLIC", async () => {
    expect(await scalar(`SELECT has_function_privilege('anon','public.delete_league_if_unused(uuid,uuid)','EXECUTE')`)).toBe(false);
    expect(await scalar(`SELECT has_function_privilege('authenticated','public.delete_league_if_unused(uuid,uuid)','EXECUTE')`)).toBe(false);
    expect(await scalar(`SELECT has_function_privilege('service_role','public.delete_league_if_unused(uuid,uuid)','EXECUTE')`)).toBe(true);
  });
});

describe("public Flex projections", () => {
  it("revokes inherited/public grants before explicitly granting projection roles", async () => {
    await db.exec("CREATE ROLE lifecycle_projection_probe NOLOGIN");
    const projections = [
      ["list_public_flex_players", "uuid, uuid, uuid[]"],
      ["list_public_flex_rating_history", "uuid, integer"],
    ] as const;
    for (const [name, args] of projections) {
      const signature = `public.${name}(${args})`;
      const revoke = `REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC, anon, authenticated;`;
      const grant = `GRANT EXECUTE ON FUNCTION ${signature} TO anon, authenticated, service_role;`;
      expect(LIFECYCLE_MIGRATION).toContain(revoke);
      expect(LIFECYCLE_MIGRATION).toContain(grant);
      expect(LIFECYCLE_MIGRATION.indexOf(revoke)).toBeLessThan(LIFECYCLE_MIGRATION.indexOf(grant));
      for (const role of ["anon", "authenticated", "service_role"]) {
        expect(await scalar(`SELECT has_function_privilege('${role}','${signature}','EXECUTE')`)).toBe(true);
      }
      expect(await scalar(`SELECT has_function_privilege('lifecycle_projection_probe','${signature}','EXECUTE')`)).toBe(false);
    }
  });

  it("filters hidden and archived league/season rows even when the projection runs as service_role", async () => {
    const visibleSeason = "c7c7c7c7-c7c7-47c7-87c7-c7c7c7c7c7c7";
    const hiddenParentSeason = "c8c8c8c8-c8c8-48c8-88c8-c8c8c8c8c8c8";
    const archivedParentSeason = "c9c9c9c9-c9c9-49c9-89c9-c9c9c9c9c9c9";
    const hiddenSeason = "cacacaca-caca-4aca-8aca-cacacacacaca";
    const archivedSeason = "cbcbcbcb-cbcb-4bcb-8bcb-cbcbcbcbcbcb";
    await db.exec(`
      INSERT INTO public.profiles (id,is_public,display_name) VALUES ('${PROJECTION_USER}',true,'Public Player');
      INSERT INTO public.flex_players (season_id,user_id) VALUES
        ('${visibleSeason}','${PROJECTION_USER}'),('${hiddenParentSeason}','${PROJECTION_USER}'),
        ('${archivedParentSeason}','${PROJECTION_USER}'),('${hiddenSeason}','${PROJECTION_USER}'),
        ('${archivedSeason}','${PROJECTION_USER}');
      INSERT INTO public.flex_rating_history (user_id,season_id,rating_after) VALUES
        ('${PROJECTION_USER}','${visibleSeason}',1500),('${PROJECTION_USER}','${hiddenParentSeason}',1510),
        ('${PROJECTION_USER}','${archivedParentSeason}',1520),('${PROJECTION_USER}','${hiddenSeason}',1530),
        ('${PROJECTION_USER}','${archivedSeason}',1540);
      UPDATE public.leagues SET is_hidden=true WHERE id='${FLEX_HIDDEN_LEAGUE}';
      UPDATE public.leagues SET status='archived' WHERE id='${FLEX_ARCHIVED_LEAGUE}';
      UPDATE public.league_seasons SET is_hidden=true WHERE id='${hiddenSeason}';
      UPDATE public.league_seasons SET status='archived' WHERE id='${archivedSeason}';
    `);
    const players = await db.query<{ season_id: string }>(
      `SELECT season_id FROM public.list_public_flex_players(NULL,$1::uuid,NULL)`, [PROJECTION_USER],
    );
    expect(players.rows.map((row) => row.season_id)).toEqual([visibleSeason]);
    const history = await db.query<{ season_id: string }>(
      `SELECT season_id FROM public.list_public_flex_rating_history($1::uuid,200)`, [PROJECTION_USER],
    );
    expect(history.rows.map((row) => row.season_id)).toEqual([visibleSeason]);
  });
});

// Live finding (coordinator, 2026-10-26): production has trg_guard_order_entitlement, which freezes
// every entitlement UPDATE except pending -> fulfilled. The snapshot backfill in 090100 must still
// fill competition_league_id / competition_season_id on rows that already exist, and the guard must
// be back in force afterwards. The main fixture above has no such trigger and empty tables at
// migration time, so it could not catch this.
const LIVE_ENTITLEMENT_GUARD = `
  CREATE FUNCTION public.guard_order_entitlement() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP = 'INSERT' THEN
      IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'ORDER_ENTITLEMENT_SERVER_ONLY' USING ERRCODE = '42501';
      END IF;
      IF NEW.state <> 'pending' THEN
        RAISE EXCEPTION 'ORDER_ENTITLEMENT_BAD_INITIAL_STATE' USING ERRCODE = '22023';
      END IF;
      RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'ORDER_ENTITLEMENT_SERVER_ONLY' USING ERRCODE = '42501';
      END IF;
      IF OLD.kind IS DISTINCT FROM NEW.kind OR OLD.target_id IS DISTINCT FROM NEW.target_id
         OR OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.order_id IS DISTINCT FROM NEW.order_id THEN
        RAISE EXCEPTION 'ORDER_ENTITLEMENT_IMMUTABLE' USING ERRCODE = '22023';
      END IF;
      IF NOT (OLD.state = 'pending' AND NEW.state = 'fulfilled') THEN
        RAISE EXCEPTION 'ORDER_ENTITLEMENT_BAD_TRANSITION' USING ERRCODE = '22023';
      END IF;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'ORDER_ENTITLEMENT_IMMUTABLE' USING ERRCODE = '22023';
  END;
  $$;
  CREATE TRIGGER trg_guard_order_entitlement BEFORE INSERT OR DELETE OR UPDATE ON public.order_entitlements
    FOR EACH ROW EXECUTE FUNCTION public.guard_order_entitlement();
`;

describe("090100 snapshot backfill against the live entitlement guard", () => {
  const L = "2a2a2a2a-2a2a-42a2-82a2-2a2a2a2a2a2a";
  const S = "2b2b2b2b-2b2b-42b2-82b2-2b2b2b2b2b2b";
  const O1 = "2c2c2c2c-2c2c-42c2-82c2-2c2c2c2c2c2c";
  const O2 = "2d2d2d2d-2d2d-42d2-82d2-2d2d2d2d2d2d";
  const E_PENDING = "2e2e2e2e-2e2e-42e2-82e2-2e2e2e2e2e2e";
  const E_FULFILLED = "2f2f2f2f-2f2f-42f2-82f2-2f2f2f2f2f2f";
  let g: PGlite;

  beforeAll(async () => {
    g = new PGlite();
    await g.exec(BASE_SCHEMA);
    await g.exec(LIVE_ENTITLEMENT_GUARD);
    await g.exec(STATUS_MIGRATION);
    await g.exec(`
      INSERT INTO public.leagues (id,name,slug,sport,format,status) VALUES ('${L}','Backfill','backfill','padel','flex_singles','active');
      INSERT INTO public.league_seasons (id,league_id,name,status,entry_fee_cents) VALUES ('${S}','${L}','S1','open',3000);
      INSERT INTO public.orders (id,status) VALUES ('${O1}','pending'),('${O2}','paid');
      INSERT INTO public.order_entitlements (id,order_id,kind,target_id,state) VALUES
        ('${E_PENDING}','${O1}','flex_entry','${S}','pending'),
        ('${E_FULFILLED}','${O2}','flex_entry','${S}','pending');
      UPDATE public.order_entitlements SET state='fulfilled' WHERE id='${E_FULFILLED}';
    `);
  });
  afterAll(async () => { await g.close(); });

  it("applies on existing rows and fills both snapshots", async () => {
    await expect(g.exec(LIFECYCLE_MIGRATION)).resolves.toBeDefined();
    const rows = (await g.query<{ id: string; competition_league_id: string; competition_season_id: string; state: string }>(
      `SELECT id, competition_league_id, competition_season_id, state FROM public.order_entitlements ORDER BY id`,
    )).rows;
    expect(rows).toEqual([
      { id: E_PENDING, competition_league_id: L, competition_season_id: S, state: "pending" },
      { id: E_FULFILLED, competition_league_id: L, competition_season_id: S, state: "fulfilled" },
    ]);
  });

  it("leaves the live guard enabled: a frozen transition is still refused afterwards", async () => {
    const enabled = (await g.query<{ tgenabled: string }>(
      `SELECT tgenabled FROM pg_trigger WHERE tgname='trg_guard_order_entitlement'`,
    )).rows[0]?.tgenabled;
    expect(enabled).toBe("O");
    await expect(g.exec(`UPDATE public.order_entitlements SET state='pending' WHERE id='${E_FULFILLED}'`))
      .rejects.toThrow(/ORDER_ENTITLEMENT_BAD_TRANSITION/);
  });
});
