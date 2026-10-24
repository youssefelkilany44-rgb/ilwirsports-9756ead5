/**
 * Phase C live-apply finding — the DB's "hash in force" must equal the app's.
 *
 * 20261022090000 trimmed with btrim(x) (spaces only), so the default text kept its trailing
 * newline and league_conduct_expected_hash() disagreed with src/lib/league-conduct.ts
 * (String.prototype.trim). Live evidence 2026-10-24: DB f6ec2e7a… vs app 914da76d….
 * 20261022099300 trims the same whitespace set. This applies 090000 then 099300 and compares
 * against the real app helper, for the default text and for organizer text with stray newlines.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { expectedConductHash } from "@/lib/league-conduct";

const root = join(__dirname, "..", "..");
const base = readFileSync(join(root, "supabase/migrations/20261022090000_league_conduct_acceptances.sql"), "utf8");
const parity = readFileSync(join(root, "supabase/migrations/20261022099300_league_conduct_hash_trim_parity.sql"), "utf8");

function extractFunction(src: string, name: string): string {
  const re = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`);
  const m = src.match(re);
  if (!m) throw new Error(`function ${name} not found`);
  return m[0];
}

const DEFAULT_SEASON = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const NEWLINE_SEASON = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const BLANK_SEASON = "cccccccc-cccc-4ccc-8ccc-ccccccccccc3";
const ORGANIZER_TEXT = "\n\nOrganizer rules: be on time.\n\n";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE public.league_seasons (id uuid PRIMARY KEY, code_of_conduct_md text);
  `);
  for (const fn of ["league_conduct_default_markdown", "league_conduct_effective_markdown", "league_conduct_expected_hash"]) {
    await db.exec(extractFunction(base, fn));
  }
  await db.exec(parity);
  await db.query(`INSERT INTO public.league_seasons VALUES ($1, NULL), ($2, $3), ($4, $5)`, [
    DEFAULT_SEASON,
    NEWLINE_SEASON,
    ORGANIZER_TEXT,
    BLANK_SEASON,
    "\n \n",
  ]);
});

async function dbHash(season: string): Promise<string> {
  const { rows } = await db.query<{ h: string }>(`SELECT public.league_conduct_expected_hash($1::uuid) AS h`, [season]);
  return rows[0].h;
}

describe("league_conduct_expected_hash equals the app's expectedConductHash", () => {
  it("for the default text (no organizer text)", async () => {
    expect(await dbHash(DEFAULT_SEASON)).toBe(await expectedConductHash(null));
  });

  it("for organizer text padded with newlines", async () => {
    expect(await dbHash(NEWLINE_SEASON)).toBe(await expectedConductHash(ORGANIZER_TEXT));
  });

  it("treats whitespace-only organizer text as no text, like the app", async () => {
    expect(await dbHash(BLANK_SEASON)).toBe(await expectedConductHash("\n \n"));
    expect(await dbHash(BLANK_SEASON)).toBe(await expectedConductHash(null));
  });

  it("negative control: the 090000 functions alone disagree with the app (the bug this fixes)", async () => {
    const old = new PGlite();
    await old.exec(`CREATE TABLE public.league_seasons (id uuid PRIMARY KEY, code_of_conduct_md text);`);
    for (const fn of ["league_conduct_default_markdown", "league_conduct_effective_markdown", "league_conduct_expected_hash"]) {
      await old.exec(extractFunction(base, fn));
    }
    await old.query(`INSERT INTO public.league_seasons VALUES ($1, NULL)`, [DEFAULT_SEASON]);
    const { rows } = await old.query<{ h: string }>(`SELECT public.league_conduct_expected_hash($1::uuid) AS h`, [DEFAULT_SEASON]);
    expect(rows[0].h).not.toBe(await expectedConductHash(null));
  });
});
