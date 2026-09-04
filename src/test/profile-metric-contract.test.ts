import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

function source(relativePath: string) {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

describe("profile metric contracts", () => {
  it("uses the canonical attendance consistency for the profile ring", () => {
    const profileRoute = source("../routes/_tabs.profile.tsx");
    const identity = source("../lib/profile.functions.ts");

    expect(profileRoute).toContain("value={athleteStatsQ.data?.consistency ?? 0}");
    expect(identity).not.toMatch(/\bconsistency:\s*Math\.round\(\(dates\.size\s*\/\s*30\)/);
  });

  it("uses user_streaks rather than a second XP-event streak on Rewards Intelligence", () => {
    const intelligence = source("../lib/rewards-intelligence.functions.ts");

    expect(intelligence).toContain('.from("user_streaks")');
    expect(intelligence).not.toContain("eventDayKeys");
  });
});
