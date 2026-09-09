/**
 * Pins computeStoreOrderTotals to the legacy preview contract (originally the
 * orders_recompute_totals() trigger, migration
 * 20260818160000_amount_freeship_promo.sql). Only the admin preview carts
 * consume this helper now; live cart, checkout, payment, receipt and refund
 * consume `calculateCommerceQuote()` (constitution Principle II), so these
 * cases are the regression guard for the preview path only.
 */
import { describe, it, expect } from "vitest";
import { computeStoreOrderTotals } from "@/lib/store-pricing";

describe("computeStoreOrderTotals — mirrors the server trigger", () => {
  it("the reported bug: RM158 subtotal + RM10 shipping, Pro → RM160.10", () => {
    const t = computeStoreOrderTotals({
      subtotalCents: 15800,
      baseShippingCents: 1000,
      tier: "pro",
    });
    expect(t.percentDiscountCents).toBe(790); // 5% of 15800
    expect(t.shippingCents).toBe(1000);
    expect(t.totalCents).toBe(16010); // 15800 − 790 + 1000
    expect(t.effectiveSource).toBe("member");
  });

  it("free/plus tier: no discount, total = subtotal + shipping", () => {
    const t = computeStoreOrderTotals({ subtotalCents: 15800, baseShippingCents: 1000, tier: "free" });
    expect(t.percentDiscountCents).toBe(0);
    expect(t.totalCents).toBe(16800);
  });

  it("elite: 10% AND free shipping waived", () => {
    const t = computeStoreOrderTotals({ subtotalCents: 15800, baseShippingCents: 1000, tier: "elite" });
    expect(t.percentDiscountCents).toBe(1580);
    expect(t.shippingWaived).toBe(true);
    expect(t.shippingCents).toBe(0);
    expect(t.totalCents).toBe(14220); // 15800 − 1580 + 0
  });

  it("GREATEST(member, reward): a 15% reward beats Pro 5%", () => {
    const t = computeStoreOrderTotals({
      subtotalCents: 10000,
      baseShippingCents: 1000,
      tier: "pro",
      rewardPercent: 15,
    });
    expect(t.effectivePct).toBe(15);
    expect(t.effectiveSource).toBe("reward");
    expect(t.percentDiscountCents).toBe(1500);
    expect(t.totalCents).toBe(9500); // 10000 − 1500 + 1000
  });

  it("GREATEST(member, reward): Pro 5% beats a 3% reward", () => {
    const t = computeStoreOrderTotals({
      subtotalCents: 10000,
      baseShippingCents: 1000,
      tier: "pro",
      rewardPercent: 3,
    });
    expect(t.effectivePct).toBe(5);
    expect(t.effectiveSource).toBe("member");
    expect(t.percentDiscountCents).toBe(500);
  });

  it("percent applies to the FIXED subtotal (after bundle/signup/volume)", () => {
    const t = computeStoreOrderTotals({
      subtotalCents: 10000,
      bundleCents: 1000,
      signupCents: 500,
      volumeCents: 500,
      baseShippingCents: 1000,
      tier: "elite",
    });
    expect(t.fixedSubtotalCents).toBe(8000);
    expect(t.percentDiscountCents).toBe(800); // 10% of 8000
    expect(t.shippingCents).toBe(0); // elite waives shipping
    expect(t.totalCents).toBe(7200);
  });

  it("fixed-amount promo code EXCLUDES the member percent (non-stacking)", () => {
    const t = computeStoreOrderTotals({
      subtotalCents: 10000,
      baseShippingCents: 1000,
      tier: "pro",
      rewardAmountCents: 2000,
    });
    expect(t.memberPct).toBe(0); // member perk suppressed by the amount code
    expect(t.percentDiscountCents).toBe(0);
    expect(t.rewardAmountAppliedCents).toBe(2000);
    expect(t.totalCents).toBe(9000); // 10000 − 2000 + 1000
  });

  it("fixed-amount reward is capped at the product total (never negative)", () => {
    const t = computeStoreOrderTotals({
      subtotalCents: 3000,
      baseShippingCents: 1000,
      tier: "free",
      rewardAmountCents: 999999,
    });
    expect(t.rewardAmountAppliedCents).toBe(3000);
    expect(t.totalCents).toBe(1000); // product 0 + shipping 1000
  });

  it("free-shipping promo excludes member percent and zeroes shipping", () => {
    const t = computeStoreOrderTotals({
      subtotalCents: 10000,
      baseShippingCents: 1500,
      tier: "pro",
      rewardFreeShipping: true,
    });
    expect(t.memberPct).toBe(0);
    expect(t.shippingCents).toBe(0);
    expect(t.totalCents).toBe(10000);
  });

  it("free shipping by threshold zeroes shipping without a perk", () => {
    const t = computeStoreOrderTotals({
      subtotalCents: 30000,
      baseShippingCents: 1500,
      freeShippingByThreshold: true,
      tier: "free",
    });
    expect(t.shippingCents).toBe(0);
    expect(t.totalCents).toBe(30000);
  });

  // The exact screenshot Youssef reported: Home Kit RM79 + RM10 shipping, Pro.
  // Cart AND Checkout now derive this from THIS function, so both read RM85.05.
  it("screenshot case: Home Kit RM79 + RM10 ship, Pro → RM85.05", () => {
    const t = computeStoreOrderTotals({
      subtotalCents: 7900,
      baseShippingCents: 1000,
      tier: "pro",
    });
    expect(t.percentDiscountCents).toBe(395); // 5% of 7900
    expect(t.shippingCents).toBe(1000); // Pro is not elite — shipping stays
    expect(t.totalCents).toBe(8505); // 79.00 − 3.95 + 10.00 = RM85.05
    expect(t.effectiveSource).toBe("member");
  });

  // Server-exactness of rounding. The cart previously used
  // memberSavingsForCart = fixed − round(fixed × (1 − pct/100)), which is
  // off-by-one from the trigger's round(fixed × pct/100) on half-cent edges.
  // This pins the cart onto the server's rule (RM19.90 Pro → 100¢, not 99¢).
  it("member discount is server-exact round(fixed × pct), no off-by-one", () => {
    const t = computeStoreOrderTotals({ subtotalCents: 1990, tier: "pro" });
    expect(t.percentDiscountCents).toBe(100); // round(1990 × 0.05) = round(99.5) = 100
  });
});
