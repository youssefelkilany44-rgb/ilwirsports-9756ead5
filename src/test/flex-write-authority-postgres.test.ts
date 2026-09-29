import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";

/**
 * FLEX WRITE AUTHORITY — REAL PostgreSQL proof for migration
 * 20260925120000_flex_write_authority_hardening.sql (NOT yet applied to prod).
 *
 * Method: disposable postgres:17-alpine, schema-faithful tables, the NEW
 * migration file applied VERBATIM from disk, then the matrix below runs as
 * ordinary `authenticated` role with per-user auth.uid() seam — direct
 * SQL/PostgREST-shape statements, never the service role and never only the
 * application handlers.
 *
 * Faithfulness notes (deviations from production, all inert to the matrix):
 * - auth.users is stubbed by the auth.uid() GUC seam (production Supabase
 *   wiring); a CONTROL proves the seam resolves per caller.
 * - app_role enum is created WITH super_admin (production added the value in
 *   a later migration than the 20260510 base).
 * - profiles/leagues/seasons/divisions/sessions/players are minimal shells
 *   with the keys/columns the flex policies join on.
 * - flex_matches / flex_match_attendance / flex_match_results DDL mirrors
 *   the target columns (including the TEXT qr_token).
 * - Base table grants mirror production (flex_matches + results: all four;
 *   attendance: SELECT/INSERT/DELETE). Base RLS policies model the observed
 *   target, including the older self-or-organizer INSERT policy still present.
 * - The anti-grinding BEFORE INSERT trigger is not installed: with <3
 *   matches per pair it is inert, and it is untouched by the migration.
 *
 * Evidence class: DISPOSABLE_POSTGRES. Without docker the suite SKIPs loudly.
 */

const CONTAINER = `ilwir-flexauth-0925-${process.pid}`;
const PG_USER = "postgres";
const PG_PASSWORD = "flexauth_0925_test_pw";
const MIGRATION = "supabase/migrations/20260925120000_flex_write_authority_hardening.sql";

// Fixed actor identities.
const ALICE = "a1111111-1111-4111-8111-111111111111"; // side A owner
const BOB = "b2222222-2222-4222-8222-222222222222"; // side B owner
const CARLA = "c3333333-3333-4333-8333-333333333333"; // partner A
const DAVE = "d4444444-4444-4444-8444-444444444444"; // partner B
const OLGA = "e5555555-5555-4555-8555-555555555555"; // league organizer
const ADAM = "f6666666-6666-4666-8666-666666666666"; // admin
const SAM = "a7777777-7777-4777-8777-777777777777"; // super_admin ONLY
const MOD = "b8888888-8888-4888-8888-888888888888"; // moderator only
const MALLORY = "c9999999-9999-4999-8999-999999999999"; // outsider, no roles

const TOKEN_M1 = "11111111-2222-4333-8444-555555555555";
const TOKEN_M2 = "22222222-3333-4444-8555-666666666666";
const TOKEN_M3_OLD = "33333333-4444-4555-8666-777777777777";
const TOKEN_ROT_A = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const TOKEN_ROT_B = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";

const DOCKER_OK: boolean = (() => {
  try {
    execFileSync("docker", ["info"], { stdio: "pipe", timeout: 5000 });
    return true;
  } catch {
    return false;
  }
})();

if (!DOCKER_OK) {
  console.warn("[flex-write-authority] SKIP: docker CLI/daemon unavailable — no engine proof ran.");
}

function psql(sql: string): string {
  return execFileSync(
    "docker",
    [
      "exec",
      CONTAINER,
      "psql",
      "-U",
      PG_USER,
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      sql,
    ],
    { stdio: "pipe", maxBuffer: 16 * 1024 * 1024 },
  ).toString("utf8");
}

function query(sql: string): string {
  // -tA still prints command tags (INSERT 0 1); strip them so RETURNING
  // callers receive only the data row.
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-tAc", sql],
    { stdio: "pipe", maxBuffer: 16 * 1024 * 1024 },
  )
    .toString("utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(
      (l) =>
        l !== "" &&
        !/^(INSERT 0 \d+|UPDATE \d+|DELETE \d+|SELECT \d+|SET|GRANT|REVOKE|CREATE .*|DROP .*|ALTER .*)$/.test(
          l,
        ),
    )
    .join("\n");
}

/** Run SQL as `authenticated` with auth.uid() pinned to a caller. */
function asUser(uid: string, sql: string): { ok: boolean; out: string } {
  try {
    const out = query(`SET ROLE authenticated; SET ilwir.test_uid = '${uid}'; ${sql}`);
    return { ok: true, out };
  } catch (err: any) {
    const std = err?.stderr?.toString?.() ?? "";
    return { ok: false, out: `${std}\n${err?.message ?? String(err)}` };
  }
}

/**
 * Denial assertion. psql does not print SQLSTATE by default, so policy
 * denials are matched by their canonical messages (all 42501 in PG):
 * privilege / row-level-security violations, or the trigger's named
 * exception. RLS-blocked UPDATEs that match zero rows succeed with
 * UPDATE 0 instead — those cases assert unchanged state, not error.
 */
function denies(r: { ok: boolean; out: string }, code: string | RegExp): void {
  expect(r.ok, `expected DENIAL but statement succeeded: ${r.out}`).toBe(false);
  expect(r.out).toMatch(code);
}

const POLICY_DENIED = /permission denied|violates row-level security|42501/;

const execFileAsync = promisify(execFile);
async function asUserAsync(uid: string, sql: string): Promise<{ ok: boolean; out: string }> {
  try {
    const { stdout } = await execFileAsync(
      "docker",
      [
        "exec",
        CONTAINER,
        "psql",
        "-U",
        PG_USER,
        "-d",
        "postgres",
        "-tAc",
        `SET ROLE authenticated; SET ilwir.test_uid = '${uid}'; ${sql}`,
      ],
      { maxBuffer: 16 * 1024 * 1024 },
    );
    return { ok: true, out: String(stdout).trim() };
  } catch (err: any) {
    const std = err?.stderr?.toString?.() ?? "";
    return { ok: false, out: `${std}\n${err?.message ?? String(err)}` };
  }
}

function rpcScan(uid: string, matchId: string, token: string) {
  return asUser(uid, `SELECT public.record_flex_scan('${matchId}', '${token}');`);
}

let M1 = "";
let M2 = "";
let M3 = "";
let M4 = "";

beforeAll(() => {
  if (!DOCKER_OK) return;
  try {
    execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
  } catch {
    /* no stale container */
  }
  execFileSync(
    "docker",
    [
      "run",
      "-d",
      "--name",
      CONTAINER,
      "-e",
      `POSTGRES_PASSWORD=${PG_PASSWORD}`,
      "postgres:17-alpine",
    ],
    { stdio: "pipe" },
  );
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const out = execFileSync(
        "docker",
        ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-tAc", "SELECT 1;"],
        { stdio: "pipe" },
      )
        .toString()
        .trim();
      if (out === "1") break;
    } catch {
      if (Date.now() > deadline) throw new Error("ephemeral postgres never became ready");
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  }

  psql(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);
  psql(`DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  psql(
    `DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  );
  psql(`GRANT USAGE ON SCHEMA public TO anon, authenticated;`);
  psql(`CREATE SCHEMA IF NOT EXISTS auth;`);
  psql(
    `CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('ilwir.test_uid', true), '')::uuid $$;`,
  );
  psql(`GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;`);
  // Vanilla postgres has no auth.role() (Supabase helper). Supabase resolves
  // it from the JWT role claim, which is UNAFFECTED by SECURITY DEFINER
  // context — but current_user IS (definer functions see the owner). A
  // current_user-based stub therefore reports service_role INSIDE every
  // definer trigger/RPC and silently disables all guards. Mirror Supabase
  // semantics via the test seam instead: no caller identity => the
  // superuser seed phase (service_role); caller identity set => the
  // authenticated test actor.
  psql(
    `CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT CASE WHEN NULLIF(current_setting('ilwir.test_uid', true), '') IS NULL THEN 'service_role' ELSE 'authenticated' END $$;`,
  );
  psql(`GRANT EXECUTE ON FUNCTION auth.role() TO anon, authenticated;`);
  psql(`GRANT USAGE ON SCHEMA auth TO anon, authenticated;`);
  // app_role WITH super_admin (production added the value after the base).
  psql(
    `DO $$ BEGIN CREATE TYPE public.app_role AS ENUM ('admin','moderator','user','super_admin'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  );
  psql(
    `CREATE TABLE IF NOT EXISTS public.user_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, role public.app_role NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (user_id, role));`,
  );
  psql(
    `CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;`,
  );
  // Minimal faithful shells.
  psql(`CREATE TABLE IF NOT EXISTS public.profiles (id uuid PRIMARY KEY);`);
  psql(
    `CREATE TABLE IF NOT EXISTS public.leagues (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organizer_id uuid);`,
  );
  psql(
    `CREATE TABLE IF NOT EXISTS public.league_divisions (id uuid PRIMARY KEY DEFAULT gen_random_uuid());`,
  );
  psql(
    `CREATE TABLE IF NOT EXISTS public.league_seasons (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), league_id uuid REFERENCES public.leagues(id) ON DELETE CASCADE);`,
  );
  psql(
    `CREATE TABLE IF NOT EXISTS public.sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid());`,
  );
  psql(
    `CREATE TABLE IF NOT EXISTS public.flex_players (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE, user_id uuid, division_id uuid REFERENCES public.league_divisions(id) ON DELETE SET NULL, rating numeric NOT NULL DEFAULT 1500);`,
  );
  // flex_matches DDL mirrors 20260618020703 + later ADD COLUMNs (qr + scans).
  psql(`CREATE TABLE public.flex_matches (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
      division_id uuid REFERENCES public.league_divisions(id) ON DELETE SET NULL,
      side_a_player_id uuid NOT NULL REFERENCES public.flex_players(id) ON DELETE CASCADE,
      side_b_player_id uuid NOT NULL REFERENCES public.flex_players(id) ON DELETE CASCADE,
      partner_a_id uuid REFERENCES public.flex_players(id) ON DELETE SET NULL,
      partner_b_id uuid REFERENCES public.flex_players(id) ON DELETE SET NULL,
      session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
      scheduled_at timestamptz,
      deuce_format text NOT NULL DEFAULT 'itf',
      status text NOT NULL DEFAULT 'proposed',
      cross_division boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
       qr_token text,
      qr_token_expires_at timestamptz,
      side_a_scanned_at timestamptz,
      side_b_scanned_at timestamptz
    );`);
  psql(`CREATE TABLE public.flex_match_attendance (
      match_id uuid NOT NULL REFERENCES public.flex_matches(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      attended_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (match_id, user_id)
    );`);
  psql(`CREATE TABLE public.flex_match_results (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      match_id uuid NOT NULL UNIQUE REFERENCES public.flex_matches(id) ON DELETE CASCADE,
      winner_side text NOT NULL CHECK (winner_side IN ('a','b')),
      sets jsonb NOT NULL,
      match_format text NOT NULL DEFAULT 'best_of_2_sts',
      reported_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
      reported_at timestamptz NOT NULL DEFAULT now(),
      confirmed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
      confirmed_at timestamptz,
      dispute_note text,
      status text NOT NULL DEFAULT 'pending_confirm'
    );`);
  // Helper tables the flex policies join on: production grants SELECT via
  // their own RLS policies; the fixture grants plain SELECT (no RLS here —
  // the matrix targets flex state tables, not helper-table reads).
  psql(
    `GRANT SELECT ON public.flex_players, public.leagues, public.league_seasons, public.league_divisions, public.profiles TO authenticated;`,
  );
  // Base table grants mirror production.
  psql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public.flex_matches TO authenticated;`);
  psql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public.flex_match_results TO authenticated;`);
  psql(`GRANT SELECT, INSERT, DELETE ON public.flex_match_attendance TO authenticated;`);
  psql(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;`);
  // Base RLS policies: CURRENT production texts (pre-migration state).
  psql(`ALTER TABLE public.flex_matches ENABLE ROW LEVEL SECURITY;`);
  psql(`ALTER TABLE public.flex_match_attendance ENABLE ROW LEVEL SECURITY;`);
  psql(`ALTER TABLE public.flex_match_results ENABLE ROW LEVEL SECURITY;`);
  psql(
    `CREATE POLICY "flex_matches readable by signed in" ON public.flex_matches FOR SELECT TO authenticated USING (true);`,
  );
  psql(`CREATE POLICY "flex_matches side or organizer insert" ON public.flex_matches FOR INSERT TO authenticated
      WITH CHECK (EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id IN (flex_matches.side_a_player_id, flex_matches.side_b_player_id) AND p.user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id WHERE s.id = flex_matches.season_id AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role))));`);
  psql(`CREATE POLICY "flex_matches side or organizer update" ON public.flex_matches FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = ANY (ARRAY[flex_matches.side_a_player_id, flex_matches.side_b_player_id, flex_matches.partner_a_id, flex_matches.partner_b_id]) AND p.user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id WHERE s.id = flex_matches.season_id AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role))))
      WITH CHECK (EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = ANY (ARRAY[flex_matches.side_a_player_id, flex_matches.side_b_player_id, flex_matches.partner_a_id, flex_matches.partner_b_id]) AND p.user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id WHERE s.id = flex_matches.season_id AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role))));`);
  psql(
    `CREATE POLICY "flex_match_results readable by signed in" ON public.flex_match_results FOR SELECT TO authenticated USING (true);`,
  );
  psql(`CREATE POLICY "flex_match_results reporter insert" ON public.flex_match_results FOR INSERT TO authenticated
      WITH CHECK (reported_by = auth.uid() AND EXISTS (SELECT 1 FROM public.flex_matches m JOIN public.flex_players p ON p.id = ANY (ARRAY[m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id]) WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid()));`);
  psql(`CREATE POLICY "flex_match_results opponent or organizer update" ON public.flex_match_results FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.flex_matches m JOIN public.flex_players p ON p.id = ANY (ARRAY[m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id]) WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.flex_matches m JOIN public.league_seasons s ON s.id = m.season_id JOIN public.leagues l ON l.id = s.league_id WHERE m.id = flex_match_results.match_id AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role))))
      WITH CHECK (EXISTS (SELECT 1 FROM public.flex_matches m JOIN public.flex_players p ON p.id = ANY (ARRAY[m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id]) WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.flex_matches m JOIN public.league_seasons s ON s.id = m.season_id JOIN public.leagues l ON l.id = s.league_id WHERE m.id = flex_match_results.match_id AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role))));`);
  psql(`CREATE POLICY "flex_match_attendance self or organizer insert" ON public.flex_match_attendance FOR INSERT TO authenticated
       WITH CHECK (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.flex_matches m JOIN public.league_seasons s ON s.id = m.season_id JOIN public.leagues l ON l.id = s.league_id WHERE m.id = flex_match_attendance.match_id AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role))));`);
  psql(`CREATE POLICY "flex_match_attendance readable by participants" ON public.flex_match_attendance FOR SELECT TO authenticated
      USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role) OR EXISTS (SELECT 1 FROM public.flex_matches m JOIN public.league_seasons s ON s.id = m.season_id JOIN public.leagues l ON l.id = s.league_id WHERE m.id = flex_match_attendance.match_id AND (l.organizer_id = auth.uid() OR EXISTS (SELECT 1 FROM public.flex_players p WHERE p.user_id = auth.uid() AND p.id IN (m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id)))));`);
  // Pre-migration column grants (20260924211019 state): revoked table SELECT + 16-col list.
  psql(`REVOKE SELECT ON public.flex_matches FROM anon, authenticated;`);
  psql(
    `GRANT SELECT (id,season_id,division_id,side_a_player_id,side_b_player_id,partner_a_id,partner_b_id,session_id,scheduled_at,deuce_format,status,cross_division,created_at,side_a_scanned_at,side_b_scanned_at,qr_token_expires_at) ON public.flex_matches TO anon, authenticated;`,
  );

  // Target already has two result guard bindings. Seed them BEFORE the
  // candidate so a replacement does not silently drop or duplicate them.
  const priorResultGuard = readFileSync(
    "supabase/migrations/20260823150500_guard_flex_match_result_update.sql",
    "utf8",
  );
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      CONTAINER,
      "psql",
      "-U",
      PG_USER,
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-q",
    ],
    { input: priorResultGuard, stdio: ["pipe", "pipe", "pipe"] },
  );
  psql(
    `CREATE TRIGGER trg_guard_flex_match_result_update BEFORE UPDATE ON public.flex_match_results FOR EACH ROW EXECUTE FUNCTION public.guard_flex_match_result_update();`,
  );

  // *** THE MIGRATION UNDER TEST — applied verbatim from the PR branch. ***
  const mig = readFileSync(MIGRATION, "utf8");
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      CONTAINER,
      "psql",
      "-U",
      PG_USER,
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-q",
    ],
    { input: mig, stdio: ["pipe", "pipe", "pipe"] },
  );

  // Seed actors.
  for (const u of [ALICE, BOB, CARLA, DAVE, OLGA, ADAM, SAM, MOD, MALLORY]) {
    psql(`INSERT INTO public.profiles (id) VALUES ('${u}') ON CONFLICT DO NOTHING;`);
  }
  psql(
    `INSERT INTO public.user_roles (user_id, role) VALUES ('${ADAM}', 'admin'), ('${SAM}', 'super_admin'), ('${MOD}', 'moderator') ON CONFLICT DO NOTHING;`,
  );
  const league = query(
    `INSERT INTO public.leagues (organizer_id) VALUES ('${OLGA}') RETURNING id;`,
  );
  const season = query(
    `INSERT INTO public.league_seasons (league_id) VALUES ('${league}') RETURNING id;`,
  );
  const pa = query(
    `INSERT INTO public.flex_players (season_id, user_id) VALUES ('${season}', '${ALICE}') RETURNING id;`,
  );
  const pb = query(
    `INSERT INTO public.flex_players (season_id, user_id) VALUES ('${season}', '${BOB}') RETURNING id;`,
  );
  const pc = query(
    `INSERT INTO public.flex_players (season_id, user_id) VALUES ('${season}', '${CARLA}') RETURNING id;`,
  );
  const pd = query(
    `INSERT INTO public.flex_players (season_id, user_id) VALUES ('${season}', '${DAVE}') RETURNING id;`,
  );
  // M1: singles accepted, live token. M2: doubles accepted, live token.
  M1 = query(
    `INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token, qr_token_expires_at) VALUES ('${season}', '${pa}', '${pb}', 'accepted', '${TOKEN_M1}', now() + interval '1 hour') RETURNING id;`,
  );
  M2 = query(
    `INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, partner_a_id, partner_b_id, status, qr_token, qr_token_expires_at) VALUES ('${season}', '${pa}', '${pb}', '${pc}', '${pd}', 'accepted', '${TOKEN_M2}', now() + interval '1 hour') RETURNING id;`,
  );
  // M3: accepted, EXPIRED token (rotation fixture).
  M3 = query(
    `INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token, qr_token_expires_at) VALUES ('${season}', '${pa}', '${pb}', 'accepted', '${TOKEN_M3_OLD}', now() - interval '1 hour') RETURNING id;`,
  );
  // M4: proposed, no token.
  M4 = query(
    `INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status) VALUES ('${season}', '${pa}', '${pb}', 'proposed') RETURNING id;`,
  );
  expect(M1.length).toBeGreaterThan(10);
}, 180_000);

afterAll(() => {
  if (!DOCKER_OK) return;
  try {
    execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
  } catch {
    /* best-effort teardown */
  }
}, 60_000);

function row(matchId: string): string {
  return query(
    `SELECT status || '|' || COALESCE(side_a_scanned_at::text,'-') || '|' || COALESCE(side_b_scanned_at::text,'-') || '|' || COALESCE(qr_token::text,'-') FROM public.flex_matches WHERE id = '${matchId}';`,
  );
}

describe("CONTROL: seams resolve per caller", () => {
  it("replay installs the match UPDATE guard without post-migration DDL and keeps result bindings", () => {
    if (!DOCKER_OK) return;
    expect(
      query(
        `SELECT data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='flex_matches' AND column_name='qr_token';`,
      ),
    ).toBe("text");
    expect(
      query(
        `SELECT tgname FROM pg_trigger WHERE tgrelid='public.flex_matches'::regclass AND NOT tgisinternal AND (tgtype & 16) = 16 AND tgenabled='O';`,
      ),
    ).toBe("guard_flex_match_update");
    expect(
      query(
        `SELECT string_agg(tgname, ',' ORDER BY tgname) FROM pg_trigger WHERE tgrelid='public.flex_match_results'::regclass AND NOT tgisinternal AND tgenabled='O';`,
      ),
    ).toBe("guard_flex_match_result_update,trg_guard_flex_match_result_update");
    expect(
      query(
        `SELECT count(*) FROM pg_policies WHERE tablename='flex_match_attendance' AND policyname='flex_match_attendance self or organizer insert';`,
      ),
    ).toBe("0");
    expect(
      query(
        `SELECT count(*) FROM pg_policies WHERE tablename='flex_match_attendance' AND policyname='flex_match_attendance participant or organizer insert';`,
      ),
    ).toBe("1");
    expect(
      query(
        `SELECT has_table_privilege('authenticated','public.flex_matches','UPDATE')::text || '|' || has_column_privilege('authenticated','public.flex_matches','side_a_scanned_at','UPDATE')::text || '|' || has_column_privilege('authenticated','public.flex_matches','qr_token','UPDATE')::text;`,
      ),
    ).toBe("false|false|true");
  });
  it("auth.uid() pins the caller, so denials below are policy — never fixture", () => {
    if (!DOCKER_OK) return;
    expect(asUser(ALICE, `SELECT auth.uid()::text;`).out).toBe(ALICE);
    expect(asUser(MALLORY, `SELECT auth.uid()::text;`).out).toBe(MALLORY);
  });
});

describe("scan timestamps are RPC-only (direct UPDATE denied)", () => {
  it("side owner cannot write their own scan column directly", () => {
    if (!DOCKER_OK) return;
    denies(
      asUser(ALICE, `UPDATE public.flex_matches SET side_a_scanned_at = now() WHERE id = '${M1}';`),
      POLICY_DENIED,
    );
  });
  it("organizer cannot write scan columns directly either", () => {
    if (!DOCKER_OK) return;
    denies(
      asUser(OLGA, `UPDATE public.flex_matches SET side_b_scanned_at = now() WHERE id = '${M1}';`),
      POLICY_DENIED,
    );
  });
  it("organizer cannot jump accepted -> confirmed or replace a live QR by direct SQL", () => {
    if (!DOCKER_OK) return;
    denies(
      asUser(OLGA, `UPDATE public.flex_matches SET status='confirmed' WHERE id='${M1}';`),
      /flex_match_update_forbidden|flex_match_invalid_transition/,
    );
    denies(
      asUser(
        OLGA,
        `UPDATE public.flex_matches SET qr_token='${TOKEN_ROT_B}', qr_token_expires_at=now()+interval '1 hour' WHERE id='${M1}';`,
      ),
      /flex_match_update_forbidden|flex_match_qr_still_valid|flex_match_qr_update_forbidden/,
    );
    expect(row(M1).split("|")[0]).toBe("accepted");
    expect(row(M1).split("|")[3]).toBe(TOKEN_M1);
  });
  it("organizer can close a reported result they already confirmed", () => {
    if (!DOCKER_OK) return;
    const m = query(`INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, side_a_scanned_at, side_b_scanned_at)
      SELECT season_id, side_a_player_id, side_b_player_id, 'reported', now(), now() FROM public.flex_matches WHERE id='${M1}' RETURNING id;`);
    query(`INSERT INTO public.flex_match_results (match_id, winner_side, sets, reported_by, status, confirmed_by)
      VALUES ('${m}', 'a', '[{"a":6,"b":3}]'::jsonb, '${ALICE}', 'confirmed', '${OLGA}') RETURNING id;`);
    const close = asUser(OLGA, `UPDATE public.flex_matches SET status='confirmed' WHERE id='${m}';`);
    expect(close.ok, close.out).toBe(true);
    expect(row(m).split("|")[0]).toBe("confirmed");
  });
  it("non-scan columns remain writable (no over-revoke)", () => {
    if (!DOCKER_OK) return;
    // scheduled_at is NOT mutable post-creation (protected-fields rule,
    // preserved verbatim from production) — session linkage is the
    // legitimately mutable column (attachVenueSession path).
    const sess = query(`INSERT INTO public.sessions DEFAULT VALUES RETURNING id;`);
    const r = asUser(
      BOB,
      `UPDATE public.flex_matches SET session_id = '${sess}' WHERE id = '${M4}';`,
    );
    expect(r.ok, r.out).toBe(true);
  });
});

describe("QR issuance/rotation is a trigger compare-and-swap", () => {
  it("replaces an unscannable legacy token with missing expiry, but cannot scan it", () => {
    if (!DOCKER_OK) return;
    const m =
      query(`INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token)
      SELECT season_id, side_a_player_id, side_b_player_id, 'accepted', 'legacy-bad-token' FROM public.flex_matches WHERE id='${M1}' RETURNING id;`);
    denies(rpcScan(ALICE, m, TOKEN_ROT_A), "invalid_qr_token");
    const rotate = asUser(
      BOB,
      `UPDATE public.flex_matches SET qr_token='${TOKEN_ROT_B}', qr_token_expires_at=now()+interval '1 hour' WHERE id='${m}';`,
    );
    expect(rotate.ok, rotate.out).toBe(true);
    expect(rpcScan(ALICE, m, TOKEN_ROT_B).ok).toBe(true);
  });

  it("refuses expiry-only renewal and uppercase unscannable issuance", () => {
    if (!DOCKER_OK) return;
    const m =
      query(`INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token, qr_token_expires_at)
      SELECT season_id, side_a_player_id, side_b_player_id, 'accepted', '${TOKEN_ROT_A}', now()-interval '1 hour' FROM public.flex_matches WHERE id='${M1}' RETURNING id;`);
    denies(
      asUser(
        BOB,
        `UPDATE public.flex_matches SET qr_token_expires_at=now()+interval '1 hour' WHERE id='${m}';`,
      ),
      "flex_match_qr_invalid_issuance",
    );
    denies(
      asUser(
        BOB,
        `UPDATE public.flex_matches SET qr_token=upper('${TOKEN_ROT_B}'), qr_token_expires_at=now()+interval '1 hour' WHERE id='${m}';`,
      ),
      "flex_match_qr_invalid_issuance",
    );
    expect(row(m).split("|")[3]).toBe(TOKEN_ROT_A);
  });
  it("refuses unscannable, missing-expiry, and unbounded QR issuance", () => {
    if (!DOCKER_OK) return;
    const m =
      query(`INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status)
      SELECT season_id, side_a_player_id, side_b_player_id, 'accepted' FROM public.flex_matches WHERE id='${M1}' RETURNING id;`);
    for (const [token, expiry] of [
      ["'not-a-uuid'", "now()+interval '1 hour'"],
      [`'${TOKEN_ROT_A}'`, "NULL"],
      [`'${TOKEN_ROT_A}'`, "now()+interval '2 years'"],
    ]) {
      denies(
        asUser(
          BOB,
          `UPDATE public.flex_matches SET qr_token=${token}, qr_token_expires_at=${expiry} WHERE id='${m}';`,
        ),
        "flex_match_qr_invalid_issuance",
      );
    }
    expect(row(m).split("|")[3]).toBe("-");
  });
  it("side B cannot churn a LIVE token by direct SQL", () => {
    if (!DOCKER_OK) return;
    denies(
      asUser(
        BOB,
        `UPDATE public.flex_matches SET qr_token = '${TOKEN_ROT_A}', qr_token_expires_at = now() + interval '1 hour' WHERE id = '${M1}';`,
      ),
      "flex_match_qr_still_valid",
    );
    expect(row(M1).split("|")[3]).toBe(TOKEN_M1);
  });
  it("outsider cannot touch the token at all", () => {
    if (!DOCKER_OK) return;
    // RLS-blocked UPDATEs succeed with UPDATE 0 — the proof is unchanged state.
    asUser(
      MALLORY,
      `UPDATE public.flex_matches SET qr_token = '${TOKEN_ROT_A}' WHERE id = '${M1}';`,
    );
    expect(row(M1).split("|")[3]).toBe(TOKEN_M1);
  });
  it("rotation of an EXPIRED token succeeds by direct SQL (legitimate path)", () => {
    if (!DOCKER_OK) return;
    const r = asUser(
      BOB,
      `UPDATE public.flex_matches SET qr_token = '${TOKEN_ROT_A}', qr_token_expires_at = now() + interval '1 hour' WHERE id = '${M3}';`,
    );
    expect(r.ok, r.out).toBe(true);
    expect(row(M3).split("|")[3]).toBe(TOKEN_ROT_A);
  });
  it("a second rotation immediately after is denied (the token is live now)", () => {
    if (!DOCKER_OK) return;
    denies(
      asUser(BOB, `UPDATE public.flex_matches SET qr_token = '${TOKEN_ROT_B}' WHERE id = '${M3}';`),
      "flex_match_qr_still_valid",
    );
  });
  it("concurrent rotations of one expired token: exactly one wins", async () => {
    if (!DOCKER_OK) return;
    const m =
      query(`INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token, qr_token_expires_at)
      SELECT season_id, side_a_player_id, side_b_player_id, 'accepted', gen_random_uuid(), now() - interval '1 hour' FROM public.flex_matches WHERE id = '${M1}' RETURNING id;`);
    const a = asUserAsync(
      BOB,
      `UPDATE public.flex_matches SET qr_token = '${TOKEN_ROT_A}', qr_token_expires_at = now() + interval '1 hour' WHERE id = '${m}';`,
    );
    const b = asUserAsync(
      BOB,
      `UPDATE public.flex_matches SET qr_token = '${TOKEN_ROT_B}', qr_token_expires_at = now() + interval '1 hour' WHERE id = '${m}';`,
    );
    const [ra, rb] = await Promise.all([a, b]);
    const wins = [ra, rb].filter((r) => r.ok);
    const losses = [ra, rb].filter((r) => !r.ok);
    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(1);
    expect(losses[0].out).toMatch(/flex_match_qr_still_valid/);
    const finalToken = row(m).split("|")[3];
    expect([TOKEN_ROT_A, TOKEN_ROT_B]).toContain(finalToken);
  });
});

describe("INSERT-time pre-population is rejected", () => {
  it("organizer cannot insert a match already marked attended", () => {
    if (!DOCKER_OK) return;
    denies(
      asUser(
        OLGA,
        `INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status) SELECT season_id, side_a_player_id, side_b_player_id, 'attended' FROM public.flex_matches WHERE id = '${M1}' RETURNING id;`,
      ),
      "flex_match_insert_protected_state",
    );
  });
  it("side player cannot insert a match with scan timestamps preset", () => {
    if (!DOCKER_OK) return;
    denies(
      asUser(
        ALICE,
        `INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, side_a_scanned_at) SELECT season_id, side_a_player_id, side_b_player_id, 'accepted', now() FROM public.flex_matches WHERE id = '${M1}' RETURNING id;`,
      ),
      "flex_match_insert_protected_state",
    );
  });
  it("side player cannot insert a match with a chosen token", () => {
    if (!DOCKER_OK) return;
    denies(
      asUser(
        ALICE,
        `INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token, qr_token_expires_at) SELECT season_id, side_a_player_id, side_b_player_id, 'accepted', '${TOKEN_ROT_A}', now() + interval '1 hour' FROM public.flex_matches WHERE id = '${M1}' RETURNING id;`,
      ),
      "flex_match_insert_protected_state",
    );
  });
  it("legitimate propose-shaped INSERT still succeeds", () => {
    if (!DOCKER_OK) return;
    const r = asUser(
      ALICE,
      `INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status) SELECT season_id, side_a_player_id, side_b_player_id, 'proposed' FROM public.flex_matches WHERE id = '${M1}' RETURNING id;`,
    );
    expect(r.ok, r.out).toBe(true);
  });
});

describe("attended requires verified scans (count alone never flips)", () => {
  it("organizer marks cannot flip accepted -> attended without scans", () => {
    if (!DOCKER_OK) return;
    expect(
      asUser(
        OLGA,
        `INSERT INTO public.flex_match_attendance (match_id, user_id) VALUES ('${M1}', '${ALICE}'), ('${M1}', '${BOB}') ON CONFLICT DO NOTHING;`,
      ).ok,
    ).toBe(true);
    denies(
      asUser(OLGA, `UPDATE public.flex_matches SET status = 'attended' WHERE id = '${M1}';`),
      "flex_match_attendance_not_proven",
    );
    expect(row(M1).split("|")[0]).toBe("accepted");
  });
  it("outsider attendance rows are still refused", () => {
    if (!DOCKER_OK) return;
    denies(
      asUser(
        MALLORY,
        `INSERT INTO public.flex_match_attendance (match_id, user_id) VALUES ('${M1}', '${MALLORY}');`,
      ),
      POLICY_DENIED,
    );
  });
});

describe("record_flex_scan RPC: ceremony at the boundary", () => {
  it("app-shaped proposed -> accepted -> token -> both scans -> reported -> confirmed", () => {
    if (!DOCKER_OK) return;
    const id = asUser(
      ALICE,
      `INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status)
      SELECT season_id, side_a_player_id, side_b_player_id, 'proposed' FROM public.flex_matches WHERE id='${M1}' RETURNING id;`,
    );
    expect(id.ok, id.out).toBe(true);
    const m = id.out;
    expect(
      asUser(BOB, `UPDATE public.flex_matches SET status='accepted' WHERE id='${m}';`).ok,
    ).toBe(true);
    expect(
      asUser(
        BOB,
        `UPDATE public.flex_matches SET qr_token='${TOKEN_ROT_B}', qr_token_expires_at=now()+interval '1 hour' WHERE id='${m}';`,
      ).ok,
    ).toBe(true);
    expect(row(m).split("|")[3]).toBe(TOKEN_ROT_B);
    // STD-02: the issuer (side B) can never verify itself.
    denies(rpcScan(BOB, m, TOKEN_ROT_B), "issuer_cannot_self_scan");
    expect(row(m).split("|")[0]).toBe("accepted");
    // Side A's in-person scan of side B's QR proves both sides.
    expect(rpcScan(ALICE, m, TOKEN_ROT_B).ok).toBe(true);
    expect(row(m).split("|")[0]).toBe("attended");
    const result = asUser(
      ALICE,
      `INSERT INTO public.flex_match_results (match_id, winner_side, sets, reported_by)
      VALUES ('${m}', 'a', '[{"a":6,"b":3}]'::jsonb, '${ALICE}') RETURNING id;`,
    );
    expect(result.ok, result.out).toBe(true);
    expect(
      asUser(ALICE, `UPDATE public.flex_matches SET status='reported' WHERE id='${m}';`).ok,
    ).toBe(true);
    const confirmed = asUser(
      BOB,
      `UPDATE public.flex_match_results SET status='confirmed', confirmed_by='${BOB}', confirmed_at=now() WHERE id='${result.out}';`,
    );
    expect(confirmed.ok, confirmed.out).toBe(true);
    expect(
      asUser(BOB, `UPDATE public.flex_matches SET status='confirmed' WHERE id='${m}';`).ok,
    ).toBe(true);
    expect(row(m).split("|")[0]).toBe("confirmed");
    denies(rpcScan(ALICE, m, TOKEN_ROT_B), "match_not_ready");
    denies(
      asUser(
        BOB,
        `UPDATE public.flex_match_results SET status='disputed' WHERE id='${result.out}';`,
      ),
      "flex_result_locked",
    );
  });

  it("a scan waiting behind a rotation revalidates the new token", async () => {
    if (!DOCKER_OK) return;
    const m =
      query(`INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token, qr_token_expires_at)
      SELECT season_id, side_a_player_id, side_b_player_id, 'accepted', '${TOKEN_M3_OLD}', now()-interval '1 hour' FROM public.flex_matches WHERE id='${M1}' RETURNING id;`);
    const rotate = asUserAsync(
      BOB,
      `BEGIN; UPDATE public.flex_matches SET qr_token='${TOKEN_ROT_B}', qr_token_expires_at=now()+interval '1 hour' WHERE id='${m}'; SELECT pg_sleep(1); COMMIT;`,
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    const scan = asUserAsync(ALICE, `SELECT public.record_flex_scan('${m}', '${TOKEN_M3_OLD}');`);
    const [rotation, staleScan] = await Promise.all([rotate, scan]);
    expect(rotation.ok, rotation.out).toBe(true);
    denies(staleScan, "invalid_qr_token");
    expect(row(m).split("|")[1]).toBe("-");
    expect(rpcScan(ALICE, m, TOKEN_ROT_B).ok).toBe(true);
  });

  it("rejects a token that expires while the scan waits for a row lock", async () => {
    if (!DOCKER_OK) return;
    const m =
      query(`INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token, qr_token_expires_at)
      SELECT season_id, side_a_player_id, side_b_player_id, 'accepted', '${TOKEN_ROT_A}', clock_timestamp()+interval '600 milliseconds' FROM public.flex_matches WHERE id='${M1}' RETURNING id;`);
    const lock = asUserAsync(
      BOB,
      `BEGIN; SELECT id FROM public.flex_matches WHERE id='${m}' FOR UPDATE; SELECT pg_sleep(1.5); COMMIT;`,
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    const scan = asUserAsync(ALICE, `SELECT public.record_flex_scan('${m}', '${TOKEN_ROT_A}');`);
    const [held, timedOut] = await Promise.all([lock, scan]);
    expect(held.ok, held.out).toBe(true);
    denies(timedOut, "qr_token_expired");
    expect(row(m).split("|")[1]).toBe("-");
  });
  it("wrong token fails WITHOUT any write", () => {
    if (!DOCKER_OK) return;
    const before = row(M1);
    denies(rpcScan(ALICE, M1, TOKEN_ROT_A), "invalid_qr_token");
    expect(row(M1)).toBe(before);
  });
  it("expired token fails WITHOUT any write", () => {
    if (!DOCKER_OK) return;
    // M3 now carries TOKEN_ROT_A (live) from the rotation test above; use a
    // dedicated expired row so ordering never matters.
    const m =
      query(`INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token, qr_token_expires_at)
      SELECT season_id, side_a_player_id, side_b_player_id, 'accepted', gen_random_uuid(), now() - interval '1 hour' FROM public.flex_matches WHERE id = '${M1}' RETURNING id;`);
    const before = row(m);
    const tok = before.split("|")[3];
    denies(rpcScan(ALICE, m, tok), "qr_token_expired");
    expect(row(m)).toBe(before);
  });
  it("outsider is refused WITHOUT any write", () => {
    if (!DOCKER_OK) return;
    const before = row(M1);
    denies(rpcScan(MALLORY, M1, TOKEN_M1), "not_participant");
    expect(row(M1)).toBe(before);
  });
  it("STD-02: issuer side B self-scan is refused WITHOUT any write", () => {
    if (!DOCKER_OK) return;
    const before = row(M1);
    denies(rpcScan(BOB, M1, TOKEN_M1), "issuer_cannot_self_scan");
    expect(row(M1)).toBe(before);
  });
  it("STD-02: issuer's doubles partner is refused too", () => {
    if (!DOCKER_OK) return;
    const before = row(M2);
    denies(rpcScan(DAVE, M2, TOKEN_M2), "issuer_cannot_self_scan");
    expect(row(M2)).toBe(before);
  });
  it("opposing side A scans the issuer's QR -> both stamped, attended exactly once", () => {
    if (!DOCKER_OK) return;
    const ra = rpcScan(ALICE, M1, TOKEN_M1);
    expect(ra.ok, ra.out).toBe(true);
    expect(ra.out).toMatch(/"already_scanned": false/);
    expect(ra.out).toMatch(/"both_scanned": true/);
    expect(row(M1).split("|")[0]).toBe("attended");
  });
  it("repeat scan after the single verifying scan writes nothing", () => {
    if (!DOCKER_OK) return;
    // Fresh accepted match: M1 is already attended from the test above.
    const m =
      query(`INSERT INTO public.flex_matches (season_id, side_a_player_id, side_b_player_id, status, qr_token, qr_token_expires_at)
      SELECT season_id, side_a_player_id, side_b_player_id, 'accepted', gen_random_uuid(), now() + interval '1 hour' FROM public.flex_matches WHERE id = '${M1}' RETURNING id;`);
    const tok = row(m).split("|")[3];
    expect(rpcScan(ALICE, m, tok).ok).toBe(true);
    const before = row(m);
    expect(before.split("|")[0]).toBe("attended");
    denies(rpcScan(ALICE, m, tok), "match_not_ready");
    expect(row(m)).toBe(before);
  });
  it("scan on a non-accepted match is refused", () => {
    if (!DOCKER_OK) return;
    denies(rpcScan(ALICE, M4, TOKEN_M1), "match_not_ready");
  });
  it("rotation hands off to scanning: the rotated live token scans", () => {
    if (!DOCKER_OK) return;
    // M3 was rotated to TOKEN_ROT_A (live) by the CAS tests above. The old
    // expired token must now fail, and the rotated token must scan.
    denies(rpcScan(ALICE, M3, TOKEN_M3_OLD), "invalid_qr_token");
    const r = rpcScan(ALICE, M3, TOKEN_ROT_A);
    expect(r.ok, r.out).toBe(true);
    expect(r.out).toMatch(/"side": "a"/);
  });
  it("doubles partner on the opposing side scans the issuer's QR", () => {
    if (!DOCKER_OK) return;
    const r = rpcScan(CARLA, M2, TOKEN_M2);
    expect(r.ok, r.out).toBe(true);
    expect(r.out).toMatch(/"side": "a"/);
    const cols = row(M2).split("|");
    expect(cols[1]).not.toBe("-");
    expect(cols[2]).not.toBe("-");
    expect(cols[0]).toBe("attended");
  });
});

describe("super_admin parity on platform-admin flex gates (negative roles included)", () => {
  it("super_admin-only inserts attendance via the admin branch", () => {
    if (!DOCKER_OK) return;
    const r = asUser(
      SAM,
      `INSERT INTO public.flex_match_attendance (match_id, user_id) VALUES ('${M2}', '${DAVE}') ON CONFLICT DO NOTHING;`,
    );
    expect(r.ok, r.out).toBe(true);
  });
  it("super_admin-only reads the QR token via RPC (non-participant)", () => {
    if (!DOCKER_OK) return;
    const r = asUser(SAM, `SELECT public.get_flex_match_qr_token('${M1}');`);
    expect(r.ok, r.out).toBe(true);
    expect(r.out).toBe(TOKEN_M1);
  });
  it("moderator-only gets no token and no admin insert", () => {
    if (!DOCKER_OK) return;
    const t = asUser(MOD, `SELECT public.get_flex_match_qr_token('${M1}');`);
    expect(t.ok, t.out).toBe(true);
    expect(t.out).toBe("");
    denies(
      asUser(
        MOD,
        `INSERT INTO public.flex_match_attendance (match_id, user_id) VALUES ('${M2}', '${DAVE}') ON CONFLICT DO NOTHING;`,
      ),
      POLICY_DENIED,
    );
  });
  it("outsider gets no token", () => {
    if (!DOCKER_OK) return;
    const t = asUser(MALLORY, `SELECT public.get_flex_match_qr_token('${M1}');`);
    expect(t.ok, t.out).toBe(true);
    expect(t.out).toBe("");
  });
  it("scanning side cannot read the credential; issuing side B can", () => {
    if (!DOCKER_OK) return;
    const t = asUser(ALICE, `SELECT public.get_flex_match_qr_token('${M1}');`);
    expect(t.ok, t.out).toBe(true);
    expect(t.out).toBe("");
    const issuer = asUser(BOB, `SELECT public.get_flex_match_qr_token('${M1}');`);
    expect(issuer.ok, issuer.out).toBe(true);
    expect(issuer.out).toBe(TOKEN_M1);
  });
});
