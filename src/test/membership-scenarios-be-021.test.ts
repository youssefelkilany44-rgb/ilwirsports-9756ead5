// 021 T054 / FR-033 — the membership scenario contract matches the real perks. Scenario B and the 24h/7d
// boosts are built, so they must not read as "Coming soon". Scenarios C and E include perks that are not built
// (voices.all, support.priority, vip), so their assertions must expect "Coming soon", not a working feature.
// Scenario D is BLOCKED: its coach-tools perk is not built, so it cannot pass as a working feature.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isPerkUnbuilt, UNBUILT_PERKS, type PerkKey } from "@/lib/membership-perks";

const ROOT = join(__dirname, "..", "..");
const PERKS_SRC = readFileSync(join(ROOT, "src/lib/membership-perks.ts"), "utf8");

describe("021 T054 membership scenario contract", () => {
  it("scenario B: the 24h and 7d boosts are built, so they are not shown as coming soon", () => {
    expect(isPerkUnbuilt("boost.24hMonthly" as PerkKey)).toBe(false);
    expect(isPerkUnbuilt("boost.7dMonthly" as PerkKey)).toBe(false);
  });

  it("scenario C: the all-four companion voices perk is unbuilt, so it asserts coming soon", () => {
    expect(UNBUILT_PERKS.has("voices.all" as PerkKey)).toBe(true);
    expect(isPerkUnbuilt("voices.all" as PerkKey)).toBe(true);
  });

  it("scenario E: priority support and VIP are unbuilt, so they assert coming soon", () => {
    expect(isPerkUnbuilt("support.priority" as PerkKey)).toBe(true);
    expect(isPerkUnbuilt("vip" as PerkKey)).toBe(true);
  });

  it("scenario D is BLOCKED: the coach-tools perk it depends on is unbuilt, so it cannot pass as a working feature", () => {
    expect(isPerkUnbuilt("leagues.coachTools" as PerkKey)).toBe(true);
  });

  it("the Barakah charitable pledge is absent from the perk key map, not listed as coming soon", () => {
    expect(PERKS_SRC).not.toMatch(/^\s*"?barakahFund"?\s*:/m);
    expect(PERKS_SRC).toContain("was REMOVED from PerkKey entirely on 2026-09-06");
  });
});
