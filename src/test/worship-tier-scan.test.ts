import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

// T049 / FR-021, SC-007 — widens the Deen-only guard (worship-never-gated.test.ts)
// to every prayer, Qibla, mosque and dhikr surface in the app: the Deen route,
// src/components/deen, prayer*/qibla*/nearest-mosque*/venue-amenities* libs.
// Control: the same detector must flag a synthetic tier-gated line.
const ROOT = process.cwd();
const TIER_GATE =
  /\b(useMembership|useMembershipTier|membershipTier|requireTier|requiresMembership|isPremium|hasTier|tierAtLeast|TierGate|PaywallGate)\b/;

function worshipFiles(): string[] {
  const out: string[] = [];
  const deen = path.join(ROOT, "src/components/deen");
  for (const f of fs.readdirSync(deen)) {
    if (/\.tsx?$/.test(f)) out.push(path.join(deen, f));
  }
  const lib = path.join(ROOT, "src/lib");
  for (const f of fs.readdirSync(lib)) {
    if (/^(prayer|qibla|nearest-mosque|venue-amenities).*\.tsx?$/.test(f)) out.push(path.join(lib, f));
  }
  out.push(path.join(ROOT, "src/routes/_tabs.deen.tsx"));
  return out;
}

function gatedLines(text: string): string[] {
  return text.split("\n").filter((line) => TIER_GATE.test(line));
}

describe("T049 / FR-021: worship libs and surfaces carry no tier check", () => {
  const files = worshipFiles();

  it("scans a non-empty set of worship surfaces that exist on disk", () => {
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const f of files) expect(fs.existsSync(f), f).toBe(true);
  });

  it("no prayer, Qibla, mosque or dhikr file contains a tier check", () => {
    const violations: string[] = [];
    for (const f of files) {
      for (const line of gatedLines(fs.readFileSync(f, "utf8"))) {
        violations.push(`${path.relative(ROOT, f)}: ${line.trim()}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("negative control: the detector flags a tier check added to a worship surface", () => {
    const synthetic = "  const gated = useMembershipTier() === 'gold';\n  return <Qibla />;";
    expect(gatedLines(synthetic)).toHaveLength(1);
  });
});
