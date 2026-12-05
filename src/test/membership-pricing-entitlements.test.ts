import { existsSync, readFileSync } from "node:fs";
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
  ["vip", "elite"],
];

describe("Barakah is retired as a commercial and membership promise", () => {
  it("barakahFund is gone from PerkKey, not merely labelled Coming soon", () => {
    const perks = readFileSync("src/lib/membership-perks.ts", "utf8");
    // It previously sat in UNBUILT_PERKS, which rendered a "Coming soon" chip
    // next to "10% of fees fund free sessions for others". A pledge with a
    // badge on it is still a pledge, so the key was removed from the type.
    expect(perks).not.toMatch(/\|\s*"barakahFund"/);
    expect(perks).not.toMatch(/barakahFund:\s*"elite"/);
  });

  it("no membership surface still promises a donation", () => {
    for (const file of [
      "src/routes/membership.tsx",
      "src/routes/membership.overview.tsx",
      "src/routes/membership.playbook.tsx",
      "src/routes/membership.success.tsx",
      "src/routes/elite.tsx",
    ]) {
      const src = readFileSync(file, "utf8");
      // The comments recording the removal mention it; the rendered strings
      // must not. Strip block comments before asserting.
      const rendered = src.replace(/\/\*[\s\S]*?\*\//g, "");
      expect(rendered, `${file} still renders a Barakah promise`).not.toMatch(/barakah/i);
      expect(rendered, `${file} still promises to fund sessions`).not.toMatch(/fund free sessions/i);
      expect(rendered, `${file} still promises a giving counter`).not.toMatch(/giving counter/i);
    }
  });

  it("the checkout no longer attaches a donation to a purchase", () => {
    const guest = readFileSync("src/routes/checkout.guest.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(guest).not.toMatch(/barakah/i);
    // Comments are stripped first: the file deliberately records WHY the branch
    // was removed, and naming the old columns in that note is not a live write.
    const orders = readFileSync("src/lib/orders.functions.ts", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    // The ledger write is gone entirely, not merely guarded.
    expect(orders).not.toContain("barakah_fund_ledger");
    expect(orders).not.toContain("barakah_contribution_cents");
  });

  it("NEGATIVE CONTROL: the spiritual Barakah surfaces are deliberately untouched", () => {
    // The removal is of the money promise, not of the idea. If this ever fails,
    // the sweep went too far.
    expect(existsSync("src/components/BarakahAmbience.tsx")).toBe(true);
    expect(existsSync("src/components/barakah/BarakahBackdrop.tsx")).toBe(true);
    expect(existsSync("src/routes/settings.barakah.tsx")).toBe(true);
  });
});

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
    expect(membershipPage).toContain('t("hk.freeHere")');
  });
});

describe("membership entitlements — exact minimum tiers", () => {
  it.each(expectedGates)("%s begins at %s", (perk, tier) => {
    expect(requiredTierFor(perk)).toBe(tier);
    expect(hasPerk("free", perk)).toBe(false);
    expect(hasPerk(tier, perk)).toBe(true);
  });
});

describe("the Barakah commerce chokepoint holds", () => {
  it("computeGwpState reports a barakah offer as inactive, whatever the row says", async () => {
    const { computeGwpState } = await import("@/lib/store-offers");
    const live: any = {
      id: "o1",
      active: true,
      reward_type: "barakah",
      threshold_cents: 15000,
      currency: "MYR",
      barakah_amount_cents: 500,
    };
    // Even an active row above its threshold renders nothing.
    expect(computeGwpState(50000, live).active).toBe(false);
    expect(computeGwpState(0, live).active).toBe(false);
  });

  it("NEGATIVE CONTROL: a product gift-with-purchase still works", async () => {
    // Without this, the assertion above would pass on a function that returns
    // inactive for everything.
    const { computeGwpState } = await import("@/lib/store-offers");
    const gift: any = {
      id: "o2",
      active: true,
      reward_type: "product",
      threshold_cents: 15000,
      currency: "MYR",
      gift_product: { title: "ILWIR Cap" },
    };
    const state = computeGwpState(20000, gift);
    expect(state.active).toBe(true);
    expect((state as any).reached).toBe(true);
    expect((state as any).message).toContain("ILWIR Cap");
  });

  it("no gift-with-purchase copy offers to fund a session", async () => {
    const { computeGwpState } = await import("@/lib/store-offers");
    const gift: any = {
      id: "o3",
      active: true,
      reward_type: "product",
      threshold_cents: 15000,
      currency: "MYR",
    };
    for (const subtotal of [0, 20000]) {
      const msg = String((computeGwpState(subtotal, gift) as any).message ?? "");
      expect(msg).not.toMatch(/newcomer|fund|barakah/i);
    }
  });

  it("the migration deactivates and then blocks reactivation", () => {
    const sql = readFileSync(
      "supabase/migrations/20260906050000_retire_barakah_commercial_offer.sql",
      "utf8",
    );
    expect(sql).toMatch(/UPDATE public\.store_gwp_offers[\s\S]*SET active = false/);
    expect(sql).toContain("store_gwp_offers_no_active_barakah");
    // Nothing destructive: history has to survive.
    expect(sql).not.toMatch(/DROP TABLE|DELETE FROM|DROP COLUMN/i);
  });
});
