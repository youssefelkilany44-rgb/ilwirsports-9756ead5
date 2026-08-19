/**
 * Tier × product checkout matrix — exercised against the REAL single source of
 * truth `computeStoreOrderTotals` (which mirrors the `orders_recompute_totals`
 * DB trigger), NOT a re-implemented copy. This is the "one user with no tier +
 * one paying user at each tier, buying all three products" coverage:
 *
 *   Signal Jersey            RM79   (7900c)
 *   Match Kit                RM119  (11900c)
 *   Complete Player System   RM149  (14900c)
 *
 * Rules locked here (per store-pricing.ts / the trigger):
 *   - guest / free / plus → 0% store discount, pays shipping.
 *   - pro   → 5% off the fixed subtotal, pays shipping.
 *   - elite → 10% off the fixed subtotal AND free shipping.
 * Percent discount is round(fixed × pct/100); shipping is never discounted by
 * percent, only waived (elite / free-ship code).
 */
import { describe, expect, it } from "vitest";
import { computeStoreOrderTotals } from "@/lib/store-pricing";
import type { MembershipTier } from "@/lib/membership-perks";

const SHIP = 1000; // RM10 base shipping, below the free-ship threshold
const PRODUCTS = {
  "Signal Jersey": 7900,
  "Match Kit": 11900,
  "Complete Player System": 14900,
} as const;

// Human-verified truth (see the matrix in tier-checkout-matrix computation):
// [tier]: { [subtotal]: { total, percentDiscount, shipping, waived } }
const EXPECT: Record<
  string,
  Record<number, { total: number; disc: number; ship: number; waived: boolean }>
> = {
  guest: {
    7900: { total: 8900, disc: 0, ship: SHIP, waived: false },
    11900: { total: 12900, disc: 0, ship: SHIP, waived: false },
    14900: { total: 15900, disc: 0, ship: SHIP, waived: false },
  },
  free: {
    7900: { total: 8900, disc: 0, ship: SHIP, waived: false },
    11900: { total: 12900, disc: 0, ship: SHIP, waived: false },
    14900: { total: 15900, disc: 0, ship: SHIP, waived: false },
  },
  plus: {
    7900: { total: 8900, disc: 0, ship: SHIP, waived: false },
    11900: { total: 12900, disc: 0, ship: SHIP, waived: false },
    14900: { total: 15900, disc: 0, ship: SHIP, waived: false },
  },
  pro: {
    7900: { total: 8505, disc: 395, ship: SHIP, waived: false },
    11900: { total: 12305, disc: 595, ship: SHIP, waived: false },
    14900: { total: 15155, disc: 745, ship: SHIP, waived: false },
  },
  elite: {
    7900: { total: 7110, disc: 790, ship: 0, waived: true },
    11900: { total: 10710, disc: 1190, ship: 0, waived: true },
    14900: { total: 13410, disc: 1490, ship: 0, waived: true },
  },
};

const TIERS: Array<{ label: string; tier: MembershipTier }> = [
  { label: "guest", tier: "free" }, // guest = unauthenticated free tier
  { label: "free", tier: "free" },
  { label: "plus", tier: "plus" },
  { label: "pro", tier: "pro" },
  { label: "elite", tier: "elite" },
];

describe("tier × product checkout matrix (real computeStoreOrderTotals)", () => {
  for (const { label, tier } of TIERS) {
    for (const [name, subtotal] of Object.entries(PRODUCTS)) {
      const exp = EXPECT[label][subtotal];
      it(`${label} buying ${name} → total ${exp.total}c, discount ${exp.disc}c, shipping ${exp.ship}c`, () => {
        const t = computeStoreOrderTotals({
          subtotalCents: subtotal,
          baseShippingCents: SHIP,
          freeShippingByThreshold: false,
          tier,
        });
        expect(t.totalCents).toBe(exp.total);
        expect(t.percentDiscountCents).toBe(exp.disc);
        expect(t.shippingCents).toBe(exp.ship);
        expect(t.shippingWaived).toBe(exp.waived);
        expect(t.effectiveSource).toBe(exp.disc > 0 ? "member" : "none");
      });
    }
  }

  it("non-paying tiers pay identical totals (no phantom discount for free/plus/guest)", () => {
    const args = { subtotalCents: 11900, baseShippingCents: SHIP, freeShippingByThreshold: false };
    const guest = computeStoreOrderTotals({ ...args, tier: "free" }).totalCents;
    const free = computeStoreOrderTotals({ ...args, tier: "free" }).totalCents;
    const plus = computeStoreOrderTotals({ ...args, tier: "plus" }).totalCents;
    expect(new Set([guest, free, plus]).size).toBe(1);
  });

  it("a fixed-amount reward code excludes the member percent (never stacks)", () => {
    // Elite would normally take 10%; a fixed RM10 code zeroes member_pct.
    const t = computeStoreOrderTotals({
      subtotalCents: 11900,
      baseShippingCents: SHIP,
      tier: "elite",
      rewardAmountCents: 1000,
    });
    expect(t.memberPct).toBe(0);
    expect(t.rewardAmountAppliedCents).toBe(1000);
    // Fixed-amount code also means the elite free-shipping perk does NOT apply.
    expect(t.shippingCents).toBe(SHIP);
    expect(t.totalCents).toBe(11900 - 1000 + SHIP);
  });
});
