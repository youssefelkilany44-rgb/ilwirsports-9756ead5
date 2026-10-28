/**
 * 024 / T051 — a league never mints XP or reward points.
 *
 * Tier perks and season proposals are league surfaces. AGENTS.md keeps XP truth
 * authoritative and additive boosts paid-only, so no league code path may write
 * XP, boosts or reward points: a league result is a sporting outcome, not a
 * currency.
 *
 * This is a source guard, not a runtime probe. It walks the whole Phase-A
 * surface — lib, routes, components and the four migrations — and refuses the
 * five writers that exist elsewhere in the app. The surface count is asserted
 * first so a broken glob cannot pass by finding nothing.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

function matches(pattern: RegExp): string[] {
  const out: string[] = [];
  for (const dir of ["src/lib/leagues", "src/components/leagues"]) {
    for (const file of walk(path.join(ROOT, dir))) {
      if (pattern.test(readFileSync(file, "utf8"))) out.push(path.relative(ROOT, file));
    }
  }
  for (const file of readdirSync(path.join(ROOT, "src/lib"))) {
    if (!file.startsWith("league-") || !/\.ts$/.test(file)) continue;
    const full = path.join(ROOT, "src/lib", file);
    if (pattern.test(readFileSync(full, "utf8"))) out.push(path.relative(ROOT, full));
  }
  for (const dir of ["src/routes"]) {
    for (const file of readdirSync(path.join(ROOT, dir))) {
      if (!/^leagues?.*\.tsx$/.test(file) && !/^admin\.leagues?.*\.tsx$/.test(file)) continue;
      const full = path.join(ROOT, dir, file);
      if (pattern.test(readFileSync(full, "utf8"))) out.push(path.relative(ROOT, full));
    }
  }
  return out;
}

const MIGRATIONS = [
  "20261026140000_league_phase_a_foundation.sql",
  "20261026140100_league_staff_sheet_decision.sql",
  "20261026140200_league_fixture_media_rpcs.sql",
  "20261026140300_league_staff_grants_rpcs.sql",
].map((name) => ({
  name,
  body: readFileSync(path.join(ROOT, "supabase/migrations", name), "utf8"),
}));

describe("the league surface is large enough to be worth scanning", () => {
  it("walks more than sixty source files", () => {
    const files = [
      ...walk(path.join(ROOT, "src/lib/leagues")),
      ...walk(path.join(ROOT, "src/components/leagues")),
    ];
    expect(files.length).toBeGreaterThan(60);
  });

  it("finds the four Phase-A migrations", () => {
    expect(MIGRATIONS).toHaveLength(4);
    for (const migration of MIGRATIONS) expect(migration.body.length).toBeGreaterThan(500);
  });
});

describe("no league code writes XP or reward points", () => {
  const writers: { label: string; pattern: RegExp }[] = [
    { label: "award_xp RPC", pattern: /\.rpc\(\s*["'`]award_xp["'`]/ },
    { label: "xp_events table", pattern: /\.from\(\s*["'`]xp_events["'`]/ },
    { label: "xp_boosts table", pattern: /\.from\(\s*["'`]xp_boosts["'`]/ },
    { label: "product_xp_rules table", pattern: /\.from\(\s*["'`]product_xp_rules["'`]/ },
    { label: "get_my_total_xp RPC", pattern: /\.rpc\(\s*["'`]get_my_total_xp["'`]/ },
  ];

  for (const writer of writers) {
    it(`never calls ${writer.label}`, () => {
      expect(matches(writer.pattern)).toEqual([]);
    });
  }
});

describe("no Phase-A migration mints XP", () => {
  for (const migration of MIGRATIONS) {
    it(`${migration.name} touches no XP table or RPC`, () => {
      expect(migration.body).not.toMatch(/\baward_xp\b/);
      expect(migration.body).not.toMatch(/\bxp_events\b/);
      expect(migration.body).not.toMatch(/\bxp_boosts\b/);
      expect(migration.body).not.toMatch(/\bproduct_xp_rules\b/);
    });
  }
});
