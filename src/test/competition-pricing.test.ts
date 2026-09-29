import { describe, expect, it } from "vitest";
import {
  applyLeagueMemberDiscount,
  competitionFee,
  leagueDiscountPct,
  leagueMemberDiscount,
} from "@/lib/competition-pricing";
import type { MembershipTier } from "@/lib/membership-perks";

/**
 * T028 — competition fee breakdown (US6, FR-030/031/032/032a).
 *
 * The discount table itself is asserted in store-order-totals.test.ts against
 * the ONE source (store-pricing.ts). What is asserted here is that the
 * competition module CONSUMES that table correctly, enforces non-stacking,
 * and never folds the service fee into the base.
 */

const BASE = 10_000; // RM 100.00 in cents

function fee(tier: MembershipTier, extra: Partial<Parameters<typeof competitionFee>[0]> = {}) {
  return competitionFee({
    item: "Flex League entry",
    context: "Season 4",
    basePriceCents: BASE,
    tier,
    recipient: "ILWIR",
    ...extra,
  });
}

describe("competitionFee — member discount (league perk table, MEM-07)", () => {
  it("elite receives 25% off the base — the same % the server charges", () => {
    const f = fee("elite");
    expect(f.memberDiscountPct).toBe(25);
    expect(f.memberDiscountCents).toBe(2_500);
    expect(f.finalCents).toBe(7_500);
  });

  it("pro receives 10% off the base — the same % the server charges", () => {
    const f = fee("pro");
    expect(f.memberDiscountPct).toBe(10);
    expect(f.memberDiscountCents).toBe(1_000);
    expect(f.finalCents).toBe(9_000);
  });

  it("display final equals the server charge formula for every tier and odd bases", () => {
    for (const tier of ["free", "plus", "pro", "elite"] as MembershipTier[]) {
      for (const base of [1, 99, 1_001, 4_999, 12_345]) {
        const f = fee(tier, { basePriceCents: base });
        const { pct } = leagueMemberDiscount(tier);
        expect(f.finalCents).toBe(applyLeagueMemberDiscount(base, pct));
        expect(f.memberDiscountPct).toBe(leagueDiscountPct(tier));
      }
    }
  });

  it("plus (ILWIR+) receives 0%", () => {
    const f = fee("plus");
    expect(f.memberDiscountPct).toBe(0);
    expect(f.memberDiscountCents).toBe(0);
    expect(f.finalCents).toBe(BASE);
  });

  it("free receives 0%", () => {
    const f = fee("free");
    expect(f.memberDiscountPct).toBe(0);
    expect(f.finalCents).toBe(BASE);
  });
});

describe("competitionFee — non-stacking rule (FR-031)", () => {
  it("a percent promo zeroes the member discount", () => {
    const f = fee("elite", { promo: { kind: "percent", pct: 15 } });
    expect(f.memberDiscountPct).toBe(0);
    expect(f.memberDiscountCents).toBe(0);
    expect(f.promoDiscountCents).toBe(1_500);
    expect(f.finalCents).toBe(8_500);
  });

  it("an amount promo zeroes the member discount", () => {
    const f = fee("pro", { promo: { kind: "amount", valueCents: 2_000 } });
    expect(f.memberDiscountPct).toBe(0);
    expect(f.memberDiscountCents).toBe(0);
    expect(f.promoDiscountCents).toBe(2_000);
    expect(f.finalCents).toBe(8_000);
  });

  it("a free-shipping promo zeroes the member discount and adds no money discount", () => {
    const f = fee("elite", { promo: { kind: "free_shipping" } });
    expect(f.memberDiscountPct).toBe(0);
    expect(f.promoDiscountCents).toBe(0);
    expect(f.finalCents).toBe(BASE);
  });

  it("an amount promo is capped at the remaining base", () => {
    const f = fee("free", { promo: { kind: "amount", valueCents: 99_999 } });
    expect(f.promoDiscountCents).toBe(BASE);
    expect(f.finalCents).toBe(0);
  });
});

describe("competitionFee — service fee is its own line (FR-032a)", () => {
  it("service fee rides on top and is never folded into the base", () => {
    const f = fee("elite", { serviceFeeCents: 200 });
    expect(f.basePriceCents).toBe(BASE); // base unchanged
    expect(f.memberDiscountCents).toBe(2_500); // discount on base, not base+fee
    expect(f.serviceFeeCents).toBe(200);
    expect(f.finalCents).toBe(7_500 + 200);
  });

  it("null service fee means no line", () => {
    const f = fee("free", { serviceFeeCents: null });
    expect(f.serviceFeeCents).toBeNull();
    expect(f.finalCents).toBe(BASE);
  });

  it("service fee defaults to null when omitted", () => {
    expect(fee("free").serviceFeeCents).toBeNull();
  });
});

describe("competitionFee — display contract (FR-032)", () => {
  it("currency is always present and never empty", () => {
    expect(fee("free").currency).toBe("MYR");
    expect(fee("free", { currency: "usd" }).currency).toBe("USD");
    expect(fee("free", { currency: "" }).currency).toBe("MYR");
  });

  it("carries recipient and payment status for the summary surface", () => {
    const f = fee("free", { recipient: "club", paymentStatus: "pending" });
    expect(f.recipient).toBe("club");
    expect(f.paymentStatus).toBe("pending");
  });

  it("never produces a negative final", () => {
    const f = fee("free", { basePriceCents: -50 });
    expect(f.finalCents).toBe(0);
  });
});
