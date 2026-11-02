import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Klang Valley Flex Leagues · Season 1 seed guards.
 *
 * Schema truth (migration 20260617211958):
 *   - leagues.slug is UNIQUE → the seed's natural idempotency key.
 *   - league_season_status starts with draft|open|active|completed; the lifecycle migration adds archived.
 *     There is NO 'open_for_registration' value; "open" IS open-for-registration.
 *   - entry_fee_cents is an integer NOT NULL DEFAULT 0 (RM 30.00 = 3000).
 */

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const SEED_FN = "src/lib/admin-leagues.functions.ts";
const ADMIN_LIST = "src/routes/admin.leagues.index.tsx";
const SEASONS_MIGRATION = "supabase/migrations/20260617211958_eb330809-d3ed-41fe-87b9-cdebddbacb66.sql";
const LIFECYCLE_MIGRATION = "supabase/migrations/20261026090100_league_lifecycle_guarded_delete.sql";

const EXPECTED_LEAGUES = [
  { name: "KL Tennis Singles Flex League", sport: "tennis", format: "flex_singles", city: "Kuala Lumpur" },
  { name: "Selangor Padel Doubles Flex League", sport: "padel", format: "flex_doubles", city: "Shah Alam" },
  { name: "Subang Pickleball Flex League", sport: "pickleball", format: "flex_singles", city: "Subang Jaya" },
  { name: "PJ Badminton Singles Flex", sport: "badminton", format: "flex_singles", city: "Petaling Jaya" },
];

describe("SEED-1 · inaugural league roster completeness", () => {
  const src = read(SEED_FN);

  it("defines exactly the 4 Klang Valley Season 1 leagues with correct sport/format/city", () => {
    for (const l of EXPECTED_LEAGUES) {
      expect(src).toContain(`name: "${l.name}"`);
      expect(src).toContain(`sport: "${l.sport}"`);
      expect(src).toContain(`format: "${l.format}" as const`);
      expect(src).toContain(`city: "${l.city}"`);
    }
  });

  it("every seed league carries a stable slug dedupe key suffixed -s1", () => {
    const slugs = [...src.matchAll(/slug: "([a-z0-9-]+-s1)"/g)].map((m) => m[1]);
    expect(slugs.length).toBe(4);
    expect(new Set(slugs).size).toBe(4);
    for (const slug of slugs) {
      expect(slug).toMatch(/^[a-z0-9-]+$/); // createFlexLeague-compatible slug grammar
    }
  });

  it("entry fees are clean integer cents (RM 30.00 = 3000), never floats", () => {
    const fees = [...src.matchAll(/entry_fee_cents: (\d+),/g)].map((m) => Number(m[1]));
    expect(fees.length).toBe(4);
    for (const fee of fees) {
      expect(Number.isInteger(fee)).toBe(true);
      expect(fee % 100).toBe(0); // whole-ringgit pricing, no fractional cents
      expect(fee).toBeGreaterThan(0);
    }
  });
});

describe("SEED-2 · schema-conformant season status", () => {
  it("DB enum has no open_for_registration — seed uses 'open' (its schema meaning)", () => {
    const migration = read(SEASONS_MIGRATION);
    expect(migration).toContain(
      "CREATE TYPE public.league_season_status AS ENUM ('draft','open','active','completed')",
    );
    const src = read(SEED_FN);
    // Season inserts in the seed fn use status "open" (open-for-registration);
    // the league shell is inserted "active" so it appears in discovery.
    const seasonInserts = [...src.matchAll(/from\("league_seasons"\)\.insert\(\{[\s\S]*?status: "([a-z]+)"/g)].map(
      (m) => m[1],
    );
    expect(seasonInserts.length).toBe(2);
    for (const s of seasonInserts) expect(s).toBe("open");
  });

  it("seed seasons are MYR with a bounded player cap matching createFlexSeason defaults", () => {
    const src = read(SEED_FN);
    expect(src).toContain('currency: "MYR"');
    expect(src).toContain("max_teams: 32");
  });

  it("generated Supabase types agree with the migration enum (drift detector)", () => {
    const types = read("src/integrations/supabase/types.ts");
    const union = types.match(/^[ \t]{6}league_season_status:\s*((?:(?:\|[ \t]*)?"[^"]+"[ \t]*\n?[ \t]*)+)/m)?.[1];
    expect(union).toBeDefined();
    const actual = [...union!.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    const initial = read(SEASONS_MIGRATION).match(/CREATE TYPE public\.league_season_status AS ENUM\s*\(([^)]+)\)/)?.[1];
    expect(initial).toBeDefined();
    const initialValues = [...initial!.matchAll(/'([^']+)'/g)].map((match) => match[1]);
    const archiveMigration = read("supabase/migrations/20261026090000_league_lifecycle_archive_status.sql");
    const addedValues = [...archiveMigration.matchAll(/ALTER TYPE public\.league_season_status ADD VALUE IF NOT EXISTS '([^']+)'/g)].map((match) => match[1]);
    expect(addedValues).toEqual(["archived"]);
    expect(actual).toEqual([...initialValues, ...addedValues]);
  });
});

describe("SEED-3 · idempotency + admin gating", () => {
  const src = read(SEED_FN);

  it("seed fn is admin-gated server-side (has_role admin), not UI-gated only", () => {
    const handlerIdx = src.indexOf("export const seedSeasonOneLeagues");
    const body = src.slice(handlerIdx);
    expect(body.indexOf("await assertAdmin(supabase, userId)")).toBeGreaterThan(-1);
    expect(body.indexOf("await assertAdmin(supabase, userId)")).toBeLessThan(
      body.indexOf('.from("leagues")'),
    );
  });

  it("re-running skips existing leagues by slug lookup instead of erroring on UNIQUE violation", () => {
    const loopBody = src.slice(src.indexOf("for (const def of SEASON1_SEED_LEAGUES)"));
    const lookupIdx = loopBody.indexOf('.eq("slug", def.slug)');
    const insertIdx = loopBody.indexOf('.from("leagues")\n        .insert(');
    expect(lookupIdx).toBeGreaterThan(-1);
    expect(lookupIdx).toBeLessThan(insertIdx);
    expect(loopBody).toMatch(/skipped\.push\(def\.slug\)/);
  });

  it("partial-run repair: a pre-existing shell league still gets its missing Season 1 row", () => {
    const loopBody = src.slice(src.indexOf("for (const def of SEASON1_SEED_LEAGUES)"));
    expect(loopBody).toMatch(/count: "exact", head: true/);
    expect(loopBody).toMatch(/if \(\(count \?\? 0\) === 0\)/);
  });

  it("shared audited create RPC seeds the canonical E/A/B/C/V division rows", () => {
    const seedDivs = src.slice(src.indexOf("const SEED_DIVISIONS"), src.indexOf("export const seedSeasonOneLeagues"));
    const expected = [
      ["E", "Elite", 1800, null, 0],
      ["A", "Division A", 1600, 1799, 1],
      ["B", "Division B", 1400, 1599, 2],
      ["C", "Division C", null, 1399, 3],
      ["V", "Veterans", null, null, 4],
    ] as Array<[string, string, number | null, number | null, number]>;
    for (const [code, name, min, max, sort] of expected) {
      expect(seedDivs).toContain(`code: "${code}", name: "${name}", min_rating: ${min}, max_rating: ${max}, sort: ${sort}`);
    }
    const sharedCreate = read("src/lib/leagues/lifecycle-create.server.ts");
    expect(sharedCreate).toContain('rpcCreate("create_league_with_lifecycle_audit"');
    const migration = read(LIFECYCLE_MIGRATION);
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.create_league_with_lifecycle_audit");
    const flexInsertStart = migration.indexOf("IF p_format IN ('flex_singles', 'flex_doubles') THEN");
    const flexInsertEnd = migration.indexOf("END IF;", flexInsertStart);
    expect(flexInsertStart).toBeGreaterThan(-1);
    const flexInsert = migration.slice(flexInsertStart, flexInsertEnd);
    for (const [code, name, min, max, sort] of expected) {
      const sqlMin = min === null ? "NULL" : String(min);
      const sqlMax = max === null ? "NULL" : String(max);
      expect(flexInsert).toContain(`(v_league.id, '${code}', '${name}', ${sqlMin}, ${sqlMax}, ${sort})`);
    }
  });

  it("each created league is audit-trailed under a dedicated action", () => {
    const loopBody = src.slice(src.indexOf("for (const def of SEASON1_SEED_LEAGUES)"));
    expect(loopBody).toContain('action: "league.seed_season_one"');
  });
});

describe("SEED-4 · admin console wiring", () => {
  it("leagues index exposes the one-tap seed CTA bound to the server fn", () => {
    const ui = read(ADMIN_LIST);
    expect(ui).toContain("seedSeasonOneLeagues");
    expect(ui).toContain('data-testid="seed-season1-cta"');
    expect(ui).toContain('"admin", "leagues"'); // invalidates list after seeding
  });
});
