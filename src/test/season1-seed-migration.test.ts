import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Season 1 SQL seed migration guards (20260825030000).
 *
 * Complements admin-league-season1-seed.test.ts (the server-fn seeder) by
 * certifying the owner-appliable SQL path: division CHECK relaxation, the
 * exact fee/division matrix from the directive, idempotency, and a
 * post-seed discoverability postcondition.
 */

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const MIGRATION = "supabase/migrations/20260825030000_seed_kv_flex_season1.sql";
const DIVISIONS_MIG = "supabase/migrations/20260618020703_4fd10f63-9c20-4f66-8145-d29a7817e3d6.sql";

describe("SEED-SQL-1 · division CHECK relaxation is forward-only", () => {
  const sql = read(MIGRATION);

  it("drops the old CHECK by name and re-adds a superset vocabulary", () => {
    expect(sql).toContain("DROP CONSTRAINT IF EXISTS league_divisions_code_check");
    expect(sql).toMatch(
      /ADD CONSTRAINT league_divisions_code_check\s*\n?\s*CHECK \(\s*\n?\s*code IN \(/,
    );
  });

  it("keeps canonical E/A/B/C/V valid (old rows never orphaned)", () => {
    for (const c of ["'E'", "'A'", "'B'", "'C'", "'V'"]) {
      expect(sql).toContain(c);
    }
  });

  it("adds exactly the custom codes: PREMIER/CHALLENGER/OPEN/NOVICE/TIER1-3", () => {
    for (const c of [
      "'PREMIER'",
      "'CHALLENGER'",
      "'OPEN'",
      "'NOVICE'",
      "'TIER1'",
      "'TIER2'",
      "'TIER3'",
    ]) {
      expect(sql).toContain(c);
    }
  });

  it("original constraint existed in the base schema (we are relaxing, not inventing)", () => {
    const base = read(DIVISIONS_MIG);
    expect(base).toMatch(/code text NOT NULL CHECK \(code IN \('E','A','B','C','V'\)\)/);
  });
});

describe("SEED-SQL-2 · the four flagship leagues with directive-exact economics", () => {
  const sql = read(MIGRATION);

  const LEAGUES = [
    { slug: "kl-tennis-singles-flex-league-s1", fee: 3000, format: "flex_singles", sport: "tennis" },
    { slug: "selangor-padel-doubles-flex-league-s1", fee: 6000, format: "flex_doubles", sport: "padel" },
    { slug: "subang-jaya-pickleball-singles-ladder-s1", fee: 2500, format: "flex_singles", sport: "pickleball" },
    { slug: "pj-badminton-singles-league-s1", fee: 2500, format: "flex_singles", sport: "badminton" },
  ];

  for (const l of LEAGUES) {
    it(`${l.slug}: RM ${(l.fee / 100).toFixed(2)} · ${l.format} · open Season 1`, () => {
      expect(sql).toContain(`'${l.slug}'`);
      expect(sql).toContain(`'${l.sport}'`);
      expect(sql).toContain(`'${l.format}'`);
      // Fee appears in its league's INSERT (value + currency pairing).
      expect(sql).toContain(`'Season 1', ${l.fee}, 'MYR', 32, 'open'`);
    });
  }

  it("custom divisions match each league's tier vocabulary", () => {
    expect(sql).toMatch(/\(v_league,'PREMIER','Premier',0\),\s*\n\s*\(v_league,'CHALLENGER','Challenger',1\)/);
    expect(sql).toMatch(/\(v_league,'OPEN','Open',0\),\s*\n\s*\(v_league,'NOVICE','Novice',1\)/);
    expect(sql).toMatch(/'TIER1','Tier 1',0\)/);
    expect(sql).toMatch(/'TIER2','Tier 2',1\)/);
    expect(sql).toMatch(/'TIER3','Tier 3',2\)/);
  });

  it("every seeded league is review-approved + active (public-read policy satisfied)", () => {
    const inserts = sql.match(/INSERT INTO public\.leagues [\s\S]*?RETURNING/g) ?? [];
    expect(inserts.length).toBe(4);
    for (const ins of inserts) {
      expect(ins).toContain("'approved'");
      expect(ins).toContain("'active'");
    }
  });
});

describe("SEED-SQL-3 · idempotency + safety rails", () => {
  const sql = read(MIGRATION);

  it("league existence gated on slug; season gated on name — re-runs are no-ops", () => {
    expect((sql.match(/WHERE slug = '/g) ?? []).length).toBe(4);
    expect((sql.match(/AND s\.name = 'Season 1'/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });

  it("organizer resolved from an existing admin — hard-fails when none exists", () => {
    expect(sql).toContain("seed_requires_admin_user");
    expect(sql).toMatch(/role = 'admin'/);
  });

  it("post-seed postcondition: all four must be publicly joinable with open Season 1", () => {
    expect(sql).toContain("seed_postcondition_failed");
    expect(sql).toMatch(/review_status <> 'approved'/);
    expect(sql).toMatch(/s\.status = 'open'/);
  });

  it("never deletes or mutates pre-existing rows (append-only seed)", () => {
    expect(sql).not.toMatch(/DELETE FROM public\.leagues|DELETE FROM public\.league_seasons/i);
    expect(sql).not.toMatch(/UPDATE public\.leagues|UPDATE public\.league_seasons/i);
  });
});
