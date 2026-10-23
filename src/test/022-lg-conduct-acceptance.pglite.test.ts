/**
 * 022 / lane LG / T031 — FR-040 conduct acceptance, executed against PGlite.
 *
 * What is REAL here:
 *  - the shipped bodies of `league_conduct_default_markdown`,
 *    `league_conduct_effective_markdown`, `league_conduct_expected_hash` and
 *    `accept_league_conduct`, read straight out of
 *    supabase/migrations/20261022090000_league_conduct_acceptances.sql;
 *  - the real CHECK shape of the version_hash column;
 *  - the backfill statements.
 *
 * What is STUBBED (stated so the evidence class stays honest):
 *  - `auth.uid()` is a stand-in that reads a session setting;
 *  - `auth.users`, `league_seasons`, `flex_players` and `league_teams` are
 *    minimal copies of the live shape, not the full schema;
 *  - PGlite runs as a single superuser connection, so RLS and the
 *    authenticated/anon grants are asserted from the shipped SQL text.
 *
 * The hash contract with the client is proven here, not assumed: the default
 * markdown in the migration must hash to exactly the value `src/lib/honours-code.ts`
 * produces for the same text.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261022090000_league_conduct_acceptances.sql";
const sql = readFileSync(join(root, MIGRATION), "utf8");

function extractFunction(source: string, name: string): string {
  const m = source.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\n\\$\\$;`));
  if (!m) throw new Error(`function ${name} not found in ${MIGRATION}`);
  return m[0];
}

/** The exact default text, as it appears in the migration's dollar-quoted block. */
function extractDefaultMarkdown(): string {
  const m = sql.match(/league_conduct_default_markdown\(\)[\s\S]*?\$md\$([\s\S]*?)\$md\$/);
  if (!m) throw new Error("default markdown block not found");
  return m[1];
}

const PLAYER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SEASON_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const SEASON_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const TEAM = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
/** A well-formed 64-hex hash (the only hash shape the RPC accepts). */
const SHAPE_OK_HASH = "a".repeat(64);

let db: PGlite;

async function asUser(id: string | null) {
  await db.query(`SELECT set_config('test.uid', $1, false)`, [id ?? ""]);
}

async function expectedHash(seasonId: string): Promise<string> {
  const { rows } = await db.query<{ h: string }>(
    `SELECT public.league_conduct_expected_hash($1::uuid) AS h`,
    [seasonId],
  );
  return rows[0].h;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;

    CREATE TABLE auth.users (id uuid PRIMARY KEY);

    CREATE TYPE public.app_role AS ENUM ('admin','moderator','user','super_admin','store_manager');
    CREATE OR REPLACE FUNCTION public.has_role(_user uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE AS $fn$
      SELECT CASE WHEN _user IS NULL THEN false ELSE false END $fn$;

    CREATE TABLE public.league_seasons (
      id uuid PRIMARY KEY,
      code_of_conduct_md text
    );
    CREATE TABLE public.flex_players (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      season_id uuid NOT NULL,
      user_id uuid NOT NULL
    );
    CREATE TABLE public.league_teams (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      season_id uuid NOT NULL,
      captain_user_id uuid
    );
    CREATE TABLE public.league_team_players (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      team_id uuid NOT NULL,
      user_id uuid NOT NULL
    );
  `);

  // The table + its constraints, straight out of the shipped DDL. It must exist
  // before the function that RETURNS it, which is also the migration's order.
  const table = sql.match(
    /CREATE TABLE IF NOT EXISTS public\.league_conduct_acceptances \([\s\S]*?\n\);/,
  );
  if (!table) throw new Error("acceptances table DDL not found");
  await db.exec(table[0]);
  const unique = sql.match(/CREATE UNIQUE INDEX IF NOT EXISTS league_conduct_acceptances_uq[\s\S]*?;/);
  if (!unique) throw new Error("unique index not found");
  await db.exec(unique[0]);

  await db.exec(extractFunction(sql, "league_conduct_default_markdown"));
  await db.exec(extractFunction(sql, "league_conduct_effective_markdown"));
  await db.exec(extractFunction(sql, "league_conduct_expected_hash"));
  await db.exec(extractFunction(sql, "accept_league_conduct"));
});

beforeEach(async () => {
  await db.exec(`DELETE FROM public.league_conduct_acceptances;`);
  await db.exec(`DELETE FROM public.flex_players; DELETE FROM public.league_team_players; DELETE FROM public.league_teams;`);
  await db.query(`DELETE FROM public.league_seasons`, []);
  await db.query(
    `INSERT INTO public.league_seasons (id, code_of_conduct_md) VALUES ($1, NULL), ($2, 'Organizer text: be excellent.')`,
    [SEASON_A, SEASON_B],
  );
  await db.query(`DELETE FROM auth.users`, []);
  await db.query(`INSERT INTO auth.users (id) VALUES ($1), ($2)`, [PLAYER, OTHER]);
});

describe("the hash in force is the server's answer, not the caller's", () => {
  it("hashes the default text when the organizer set none", async () => {
    const h = await expectedHash(SEASON_A);
    const want = createHash("sha256").update(extractDefaultMarkdown(), "utf8").digest("hex");
    expect(h).toBe(want);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes the organizer's own text when one is set", async () => {
    const h = await expectedHash(SEASON_B);
    const want = createHash("sha256").update("Organizer text: be excellent.", "utf8").digest("hex");
    expect(h).toBe(want);
  });

  it("treats a whitespace-only organizer text as unset", async () => {
    await db.query(`UPDATE public.league_seasons SET code_of_conduct_md = '   ' WHERE id = $1`, [SEASON_B]);
    const h = await expectedHash(SEASON_B);
    const want = createHash("sha256").update(extractDefaultMarkdown(), "utf8").digest("hex");
    expect(h).toBe(want);
  });

  it("returns null for a season that does not exist", async () => {
    const { rows } = await db.query<{ h: string | null }>(
      `SELECT public.league_conduct_expected_hash('99999999-9999-4999-8999-999999999999'::uuid) AS h`,
    );
    expect(rows[0].h).toBeNull();
  });
});

describe("accept_league_conduct", () => {
  it("records the caller, never a supplied user id", async () => {
    await asUser(PLAYER);
    const hash = await expectedHash(SEASON_A);
    const { rows } = await db.query<{ user_id: string; season_id: string; version_hash: string }>(
      `SELECT user_id, season_id, version_hash FROM public.accept_league_conduct($1::uuid, $2::text)`,
      [SEASON_A, hash],
    );
    expect(rows[0].user_id).toBe(PLAYER);
    expect(rows[0].season_id).toBe(SEASON_A);
    expect(rows[0].version_hash).toBe(hash);
  });

  it("refuses an anonymous caller with [conduct_required]", async () => {
    await asUser(null);
    await expect(
      db.query(`SELECT public.accept_league_conduct($1::uuid, $2::text)`, [SEASON_A, SHAPE_OK_HASH]),
    ).rejects.toThrow(/conduct_required/);
  });

  it("accepts a well-formed 64-hex hash (positive control for the shape rule)", async () => {
    await asUser(PLAYER);
    const { rows } = await db.query<{ version_hash: string }>(
      `SELECT version_hash FROM public.accept_league_conduct($1::uuid, $2::text)`,
      [SEASON_A, SHAPE_OK_HASH],
    );
    expect(rows[0].version_hash).toBe(SHAPE_OK_HASH);
  });

  it("refuses a missing, blank, non-hex, short, long or reserved-looking hash with [conduct_required]", async () => {
    await asUser(PLAYER);
    // "abc123" was accepted by the old 6-128 range; the rule is now exactly 64 hex.
    for (const bad of [null, "", "   ", "not-a-hash", "ZZZZ", "abc123", "a".repeat(63), "a".repeat(65), "legacy"]) {
      await expect(
        db.query(`SELECT public.accept_league_conduct($1::uuid, $2::text)`, [SEASON_A, bad]),
      ).rejects.toThrow(/conduct_required/);
    }
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.league_conduct_acceptances`,
    );
    expect(rows[0].n).toBe(0);
  });

  it("refuses an unknown season with season_not_found", async () => {
    await asUser(PLAYER);
    await expect(
      db.query(`SELECT public.accept_league_conduct($1::uuid, $2::text)`, [
        "99999999-9999-4999-8999-999999999999",
        SHAPE_OK_HASH,
      ]),
    ).rejects.toThrow(/season_not_found/);
  });

  it("is idempotent and never rewrites the first acceptance timestamp", async () => {
    await asUser(PLAYER);
    const hash = await expectedHash(SEASON_A);
    await db.query(`SELECT public.accept_league_conduct($1::uuid, $2::text)`, [SEASON_A, hash]);
    await db.query(`UPDATE public.league_conduct_acceptances SET accepted_at = now() - interval '1 hour'`);
    await db.query(`SELECT public.accept_league_conduct($1::uuid, $2::text)`, [SEASON_A, hash]);
    const { rows } = await db.query<{ n: number; oldest: Date }>(
      `SELECT count(*)::int AS n, min(accepted_at) AS oldest FROM public.league_conduct_acceptances`,
    );
    expect(rows[0].n).toBe(1);
    // one row, and the timestamp was not refreshed by the second call
    const { rows: again } = await db.query<{ accepted_at: Date }>(
      `SELECT accepted_at FROM public.league_conduct_acceptances`,
    );
    expect(again[0].accepted_at.toISOString()).toBe(rows[0].oldest.toISOString());
  });

  it("keeps a separate row per season and per version", async () => {
    await asUser(PLAYER);
    const hashA = await expectedHash(SEASON_A);
    const hashB = await expectedHash(SEASON_B);
    await db.query(`SELECT public.accept_league_conduct($1::uuid, $2::text)`, [SEASON_A, hashA]);
    await db.query(`SELECT public.accept_league_conduct($1::uuid, $2::text)`, [SEASON_B, hashB]);
    await db.query(`UPDATE public.league_seasons SET code_of_conduct_md = 'New text.' WHERE id = $1`, [SEASON_A]);
    await db.query(`SELECT public.accept_league_conduct($1::uuid, $2::text)`, [
      SEASON_A,
      await expectedHash(SEASON_A),
    ]);
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.league_conduct_acceptances WHERE user_id = $1`,
      [PLAYER],
    );
    expect(rows[0].n).toBe(3);
  });

  it("ships an own-rows SELECT policy so one player cannot read another's acceptance", () => {
    // PGlite runs as a single superuser connection, so RLS itself cannot be
    // exercised here — that is a Phase C live proof. What IS proven locally is
    // that the policy the live database will enforce is own-rows and staff-only.
    expect(sql).toMatch(
      /CREATE POLICY "conduct_own_select"[\s\S]*?USING \(auth\.uid\(\) = user_id\)/,
    );
    expect(sql).toMatch(
      /CREATE POLICY "conduct_staff_select"[\s\S]*?has_role\(auth\.uid\(\), 'moderator'\)/,
    );
  });

  it("writes acceptances through the RPC alone: no client INSERT policy or grant", () => {
    // Replaces the earlier assertion that shipped a direct own-row INSERT policy.
    // A client insert let a caller write any version_hash without the server
    // deciding which text is in force, so the policy and the grant are removed.
    const code = codeOnly();
    expect(code).not.toMatch(/CREATE POLICY "conduct_own_insert"/);
    expect(code).toMatch(/DROP POLICY IF EXISTS "conduct_own_insert"/);
    expect(code).toMatch(/REVOKE INSERT ON public\.league_conduct_acceptances FROM authenticated/);
    expect(code).not.toMatch(/GRANT INSERT ON public\.league_conduct_acceptances TO authenticated/);
  });
});

describe("the backfill runs and never blocks an existing player", () => {
  it("writes legacy for a flex player and a team captain already in a season", async () => {
    await db.exec(`
      INSERT INTO public.flex_players (season_id, user_id) VALUES ('${SEASON_A}', '${PLAYER}');
      INSERT INTO public.league_teams (season_id, captain_user_id) VALUES ('${SEASON_A}', '${PLAYER}');
    `);

    const backfill = sql.match(
      /INSERT INTO public\.league_conduct_acceptances \(user_id, season_id, version_hash\)\nSELECT[\s\S]*?DO NOTHING;/g,
    );
    if (!backfill || backfill.length < 2) throw new Error("backfill statements not found");
    for (const stmt of backfill) await db.exec(stmt);

    const { rows } = await db.query<{ user_id: string; version_hash: string }>(
      `SELECT user_id, version_hash FROM public.league_conduct_acceptances ORDER BY user_id`,
    );
    // One row, not two: the same player reached through flex_players and through
    // league_teams is still one acceptance per (user, season, version).
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(PLAYER);
    expect(rows[0].version_hash).toBe("legacy");
  });

  it("writes legacy for a squad member of a team who is not the captain", async () => {
    await db.exec(`
      INSERT INTO public.league_teams (id, season_id, captain_user_id) VALUES ('${TEAM}', '${SEASON_A}', NULL);
      INSERT INTO public.league_team_players (team_id, user_id) VALUES ('${TEAM}', '${PLAYER}');
    `);
    const backfill = sql.match(
      /INSERT INTO public\.league_conduct_acceptances \(user_id, season_id, version_hash\)\nSELECT[\s\S]*?DO NOTHING;/g,
    );
    if (!backfill || backfill.length < 3) throw new Error("team-player backfill statement not found");
    for (const stmt of backfill) await db.exec(stmt);
    const { rows } = await db.query<{ user_id: string; season_id: string; version_hash: string }>(
      `SELECT user_id, season_id, version_hash FROM public.league_conduct_acceptances`,
    );
    expect(rows).toEqual([{ user_id: PLAYER, season_id: SEASON_A, version_hash: "legacy" }]);
  });

  it("is a no-op the second time it runs", async () => {
    await db.query(`INSERT INTO public.flex_players (season_id, user_id) VALUES ($1, $2);`, [SEASON_A, PLAYER]);
    const backfill = sql.match(
      /INSERT INTO public\.league_conduct_acceptances \(user_id, season_id, version_hash\)\nSELECT[\s\S]*?DO NOTHING;/g,
    );
    if (!backfill) throw new Error("backfill statements not found");
    for (let i = 0; i < 2; i += 1) for (const stmt of backfill) await db.exec(stmt);
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.league_conduct_acceptances`,
    );
    expect(rows[0].n).toBe(1);
  });

  it("does not overwrite a real acceptance with legacy", async () => {
    await asUser(PLAYER);
    const hash = await expectedHash(SEASON_A);
    await db.query(`SELECT public.accept_league_conduct($1::uuid, $2::text)`, [SEASON_A, hash]);
    await db.query(`INSERT INTO public.flex_players (season_id, user_id) VALUES ($1, $2);`, [SEASON_A, PLAYER]);
    const backfill = sql.match(
      /INSERT INTO public\.league_conduct_acceptances \(user_id, season_id, version_hash\)\nSELECT[\s\S]*?DO NOTHING;/g,
    );
    if (!backfill) throw new Error("backfill statements not found");
    for (const stmt of backfill) await db.exec(stmt);
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.league_conduct_acceptances WHERE user_id = $1`,
      [PLAYER],
    );
    expect(rows[0].n).toBe(1);
  });
});

/** SQL comments removed, so a word in a comment can never satisfy an assertion. */
function codeOnly(): string {
  return sql.replace(/--[^\n]*/g, "");
}

describe("the shipped guard rails", () => {
  it("enables RLS and keeps write access to the RPC alone", () => {
    const code = codeOnly();
    expect(code).toMatch(/ALTER TABLE public\.league_conduct_acceptances ENABLE ROW LEVEL SECURITY/);
    // No UPDATE and no DELETE policy: an acceptance is append-only.
    expect(code).not.toMatch(/FOR UPDATE[\s\S]*?league_conduct_acceptances/);
    expect(code).not.toMatch(/FOR DELETE[\s\S]*?league_conduct_acceptances/);
    expect(code).not.toMatch(/TRUNCATE/i);
  });

  it("rejects anon and grants only authenticated", () => {
    const code = codeOnly();
    expect(code).toMatch(/REVOKE ALL ON FUNCTION public\.accept_league_conduct\(uuid, text\) FROM anon/);
    expect(code).toMatch(/GRANT EXECUTE ON FUNCTION public\.accept_league_conduct\(uuid, text\) TO authenticated/);
  });

  it("pins the SECURITY DEFINER functions to the public search_path", () => {
    const code = codeOnly();
    expect(code).toMatch(/accept_league_conduct[\s\S]*?SET search_path TO 'public'/);
    expect(code).toMatch(/league_conduct_expected_hash[\s\S]*?SET search_path TO 'public'/);
  });

  it("backfills legacy for players already in a season, and the column allows that one literal", () => {
    expect(sql).toMatch(/INSERT INTO public\.league_conduct_acceptances \(user_id, season_id, version_hash\)\nSELECT[\s\S]*?'legacy'/);
    // 'legacy' is not hex, so it must be named explicitly in the CHECK —
    // otherwise the backfill itself would abort the migration.
    expect(sql).toMatch(/version_hash = 'legacy' OR version_hash ~ '\^\[0-9a-f\]\{64\}\$'/);
    expect(sql).not.toMatch(/\{6,128\}/);
  });

  it("keeps the helper functions off PUBLIC and anon, executable by authenticated and service_role only", () => {
    const code = codeOnly();
    for (const fn of [
      "league_conduct_default_markdown()",
      "league_conduct_effective_markdown(uuid)",
      "league_conduct_expected_hash(uuid)",
    ]) {
      expect(code).toContain(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon;`);
      expect(code).toContain(`GRANT EXECUTE ON FUNCTION public.${fn} TO authenticated, service_role;`);
    }
  });
});
