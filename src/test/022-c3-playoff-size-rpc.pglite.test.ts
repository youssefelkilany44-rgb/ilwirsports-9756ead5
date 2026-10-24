/**
 * C3-E (2026-10-25) — season_playoff_top_n, executed against PGlite.
 *
 * REAL: supabase/migrations/20261025120000_season_playoff_top_n.sql, run exactly as written
 * (twice, to prove it is idempotent).
 * STUBBED: league_seasons and qualifier_rules carry only the columns the function reads; the
 * RLS policies on qualifier_rules are not replayed here (the function is definer by design).
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN; the migration is not applied live.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261025120000_season_playoff_top_n.sql"),
  "utf8",
);
const SEASON_WITH_RULE = "11111111-1111-4111-8111-111111111111";
const SEASON_WITHOUT_RULE = "22222222-2222-4222-8222-222222222222";

let db: PGlite;

async function scalar(sql: string, params: unknown[] = []): Promise<unknown> {
  const res = await db.query(sql, params);
  return (res.rows[0] as Record<string, unknown> | undefined) ? Object.values(res.rows[0] as object)[0] : undefined;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE TABLE league_seasons (id uuid PRIMARY KEY);
    CREATE TABLE qualifier_rules (
      season_id uuid PRIMARY KEY REFERENCES league_seasons(id) ON DELETE CASCADE,
      top_n integer NOT NULL DEFAULT 8 CHECK (top_n BETWEEN 1 AND 64),
      format text NOT NULL DEFAULT 'single_elimination'
    );
    INSERT INTO league_seasons (id) VALUES ('${SEASON_WITH_RULE}'), ('${SEASON_WITHOUT_RULE}');
    INSERT INTO qualifier_rules (season_id, top_n) VALUES ('${SEASON_WITH_RULE}', 4);
  `);
  await db.exec(MIGRATION);
});

afterAll(async () => {
  await db?.close();
});

describe("season_playoff_top_n returns the season's playoff size", () => {
  it("returns the stored qualifier rule for a season that has one", async () => {
    expect(await scalar(`SELECT public.season_playoff_top_n($1::uuid)`, [SEASON_WITH_RULE])).toBe(4);
  });

  it("returns the documented default 8 for a season with no rule row", async () => {
    expect(await scalar(`SELECT public.season_playoff_top_n($1::uuid)`, [SEASON_WITHOUT_RULE])).toBe(8);
  });

  it("returns 8 for an unknown season id (no existence oracle beyond the size itself)", async () => {
    expect(
      await scalar(`SELECT public.season_playoff_top_n($1::uuid)`, ["33333333-3333-4333-8333-333333333333"]),
    ).toBe(8);
  });

  it("re-applying the migration is a no-op (idempotent)", async () => {
    await expect(db.exec(MIGRATION)).resolves.toBeDefined();
    expect(await scalar(`SELECT public.season_playoff_top_n($1::uuid)`, [SEASON_WITH_RULE])).toBe(4);
  });
});

describe("season_playoff_top_n privilege shape", () => {
  it("is a SECURITY DEFINER function with a pinned search_path", async () => {
    const res = await db.query<{ prosecdef: boolean; proconfig: string[] | null }>(
      `SELECT prosecdef, proconfig FROM pg_proc WHERE proname = 'season_playoff_top_n'`,
    );
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].prosecdef).toBe(true);
    expect(res.rows[0].proconfig ?? []).toContain("search_path=public");
  });

  it("grants EXECUTE to anon and authenticated, and to no PUBLIC grantee (grantee 0)", async () => {
    expect(await scalar(`SELECT has_function_privilege('anon', 'public.season_playoff_top_n(uuid)', 'EXECUTE')`)).toBe(true);
    expect(
      await scalar(`SELECT has_function_privilege('authenticated', 'public.season_playoff_top_n(uuid)', 'EXECUTE')`),
    ).toBe(true);
    const res = await db.query<{ grantee: number }>(
      `SELECT grantee FROM aclexplode((SELECT proacl FROM pg_proc WHERE proname = 'season_playoff_top_n'))`,
    );
    expect(res.rows.map((r) => r.grantee)).not.toContain(0);
  });

  it("returns a single integer column, so no other rule field (format, created_by) leaks", async () => {
    // Table grants and RLS on qualifier_rules are not replayed in this harness. What this proves is
    // the function's own output shape: one integer, nothing else from the rule row.
    const res = await db.query<{ n: number }>(`SELECT public.season_playoff_top_n($1::uuid) AS n`, [SEASON_WITH_RULE]);
    expect(Object.keys(res.rows[0])).toEqual(["n"]);
    expect(typeof res.rows[0].n).toBe("number");
  });
});
