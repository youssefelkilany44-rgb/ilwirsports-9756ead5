import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FREE_LIMITS,
  MEMBERSHIP_PRICING,
  hasPerk,
  requiredTierFor,
  type PerkKey,
} from "@/lib/membership-perks";

const membershipPage = readFileSync(resolve(process.cwd(), "src/routes/membership.tsx"), "utf8");

const expectedGates: ReadonlyArray<[PerkKey, "plus" | "pro" | "elite"]> = [
  ["host.unlimited", "plus"],
  ["history.full", "plus"],
  ["badge.gold", "plus"],
  ["store.earlyAccess48h", "plus"],
  ["streak.freezes2", "plus"],
  ["broadcast.instantCity", "plus"],
  ["clubs.three", "pro"],
  ["store.discount5", "pro"],
  ["fees.discount10", "pro"],
  ["fees.leagueDiscount10", "pro"],
  ["boost.24hMonthly", "pro"],
  ["ai.advancedInsights", "pro"],
  ["leagues.advancedStandings", "pro"],
  ["clubs.unlimited", "elite"],
  ["badge.eliteRing", "elite"],
  ["store.discount10", "elite"],
  ["store.freeShipping", "elite"],
  ["fees.discount25", "elite"],
  ["fees.leagueDiscount25", "elite"],
  ["fees.prioritySlot", "elite"],
  ["entry.prioritySlot", "elite"],
  ["team.featuredBadge", "elite"],
  ["boost.7dMonthly", "elite"],
  ["barakahFund", "elite"],
  ["vip", "elite"],
];

describe("membership pricing — ILWIR public contract", () => {
  it("has one shared, exact MYR price table", () => {
    expect(MEMBERSHIP_PRICING).toEqual({
      free: { monthly: 0, yearly: 0 },
      plus: { monthly: 12, yearly: 120 },
      pro: { monthly: 29, yearly: 290 },
      elite: { monthly: 59, yearly: 590 },
    });
  });

  it("drives the conversion page from the same source of truth", () => {
    expect(membershipPage).toContain("MEMBERSHIP_PRICING");
    expect(membershipPage).not.toMatch(/monthly:\s*12|yearly:\s*120|monthly:\s*29|yearly:\s*290|monthly:\s*59|yearly:\s*590/);
  });

  it("keeps Free at one community club while public hubs remain ungated", () => {
    expect(FREE_LIMITS.clubsMax).toBe(1);
    expect(membershipPage).toContain("Free · I'm here");
  });
});

describe("membership entitlements — exact minimum tiers", () => {
  it.each(expectedGates)("%s begins at %s", (perk, tier) => {
    expect(requiredTierFor(perk)).toBe(tier);
    expect(hasPerk("free", perk)).toBe(false);
    expect(hasPerk(tier, perk)).toBe(true);
  });
});
