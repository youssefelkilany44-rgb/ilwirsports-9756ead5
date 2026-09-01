/**
 * Feature-flag defaults must agree with production's seeded rows.
 *
 * The DEFAULTS map is what a brand-new browser assumes BEFORE it has ever
 * heard from the server. When production flips a flag on and the code default
 * still says false, every first paint flashes "COMING SOON" over a live
 * feature — the exact bug this file's own comment warns about. The rule runs
 * in both directions: what is off in production must be off here too.
 *
 * Production truth (verified against migrations + the owner's statement):
 *   tournaments      ON  — owner flipping it on 2026-09-01/02 (also ON in
 *                        migration 20260624045022)
 *   clubs            ON  — owner confirmed 2026-09-02 (live feature_flags row
 *                        reads enabled=true). Superseded note: the last
 *                        migration to touch it (20260603103532) set it false.
 *                        Left false until the owner says otherwise.
 *   home_store_drops OFF — genuinely off in production
 *   ai_calls         OFF — genuinely off in production
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(
  resolve(process.cwd(), "src/lib/feature-flags.tsx"),
  "utf8",
);

function defaultBlock(key: string): string {
  const marker = `DEFAULTS.${key} = {`;
  const start = src.indexOf(marker);
  expect(start, `no DEFAULTS.${key} block`).toBeGreaterThan(-1);
  const end = src.indexOf("};", start);
  return src.slice(start, end);
}

describe("feature flag defaults mirror production", () => {
  it("tournaments defaults ON — the owner is unlocking it; first paint must not flash COMING SOON", () => {
    expect(defaultBlock("tournaments")).toContain("enabled: true");
  });

  it("clubs defaults ON — owner confirmed 2026-09-02; first paint must not flash COMING SOON", () => {
    expect(defaultBlock("clubs")).toContain("enabled: true");
  });

  it("home_store_drops stays OFF — genuinely off in production", () => {
    expect(defaultBlock("home_store_drops")).toContain("enabled: false");
  });

  it("ai_calls stays OFF — genuinely off in production", () => {
    expect(defaultBlock("ai_calls")).toContain("enabled: false");
  });

  it("every feature key has an explicit default entry — no silent true", () => {
    // The reduce() seeds every key as enabled:true. The per-key blocks below
    // it are the explicit decisions; each OFF feature must have one, or the
    // seed silently ships it as live.
    for (const key of ["clubs", "home_store_drops", "tournaments", "ai_calls"]) {
      expect(src).toContain(`DEFAULTS.${key} = {`);
    }
  });

  it("the seeded migration and the code default agree on tournaments", () => {
    // Drift guard: if production's seed and the code default ever disagree
    // again, this fails and whoever flips one must decide about the other.
    const migration = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20260624045022_45cc495e-f10b-46db-b0cb-048c6188d962.sql"),
      "utf8",
    );
    expect(migration).toContain("'tournaments', true");
    expect(defaultBlock("tournaments")).toContain("enabled: true");
  });
});
