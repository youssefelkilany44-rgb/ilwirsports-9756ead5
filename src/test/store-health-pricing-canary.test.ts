/**
 * Lane A — HEALTH pricing canary, pinned.
 *
 * Legacy calculator regression retained for its remaining consumers.
 * The live health panel uses commercePricingCanary; its tests are in
 * store-health-checks.test.ts and exercise the canonical commerce kernel.
 */
import { describe, it, expect } from "vitest";
import { computeStoreOrderTotals } from "@/lib/store-pricing";

describe("health pricing canary basket", () => {
  it("quotes RM 196.00 + RM 10.00 shipping as RM 206.00", () => {
    const quote = computeStoreOrderTotals({
      subtotalCents: 19600,
      baseShippingCents: 1000,
      tier: "free",
    });
    expect(quote.fixedSubtotalCents).toBe(19600);
    expect(quote.percentDiscountCents).toBe(0);
    expect(quote.shippingCents).toBe(1000);
    expect(quote.totalCents).toBe(20600);
  });

  it("reconciles by construction: total = product portion + shipping (negative control shape)", () => {
    const quote = computeStoreOrderTotals({
      subtotalCents: 19600,
      baseShippingCents: 1000,
      tier: "free",
    });
    expect(quote.totalCents).toBe(
      quote.fixedSubtotalCents -
        quote.percentDiscountCents -
        quote.rewardAmountAppliedCents +
        quote.shippingCents,
    );
  });
});
