import { describe, it, expect } from "vitest";
import { computeStoreOrderTotals } from "@/lib/store-pricing";

describe("T313-T318: Checkout Discounts & Promo Preview Math Parity", () => {
  const subtotal = 10000; // RM 100.00
  const baseShipping = 1500; // RM 15.00

  it("T313/T314/T315: Member + percent promo code never stack and sum to total", () => {
    // Pro member (5%) with a 15% reward code
    const res = computeStoreOrderTotals({
      subtotalCents: subtotal,
      baseShippingCents: baseShipping,
      tier: "pro",
      rewardPercent: 15,
    });

    // Reward percent (15%) beats pro (5%) -> effective is 15%, source is reward
    expect(res.effectiveSource).toBe("reward");
    expect(res.effectivePct).toBe(15);
    expect(res.percentDiscountCents).toBe(1500); // 15% of 10000
    expect(res.rewardAmountAppliedCents).toBe(0);
    expect(res.shippingCents).toBe(1500);
    expect(res.totalCents).toBe(10000 - 1500 + 1500);

    // Sum of rendered lines: subtotal - percentDiscount + shipping === total
    const computedTotal = res.fixedSubtotalCents - res.percentDiscountCents - res.rewardAmountAppliedCents + res.shippingCents;
    expect(computedTotal).toBe(res.totalCents);
  });

  it("T313/T314/T315: Elite member with lower percent promo code keeps elite rate", () => {
    // Elite member (10%) with a 5% reward code
    const res = computeStoreOrderTotals({
      subtotalCents: subtotal,
      baseShippingCents: baseShipping,
      tier: "elite",
      rewardPercent: 5,
    });

    expect(res.effectiveSource).toBe("member");
    expect(res.effectivePct).toBe(10);
    expect(res.percentDiscountCents).toBe(1000); // 10%
    expect(res.shippingCents).toBe(0); // Elite gets free shipping
    expect(res.shippingWaived).toBe(true);
    expect(res.totalCents).toBe(9000);

    const computedTotal = res.fixedSubtotalCents - res.percentDiscountCents + res.shippingCents;
    expect(computedTotal).toBe(res.totalCents);
  });

  it("T316/T317: Fixed-amount promo code zeroes member discount and moves total", () => {
    // Pro member with RM 20.00 fixed amount reward
    const res = computeStoreOrderTotals({
      subtotalCents: subtotal,
      baseShippingCents: baseShipping,
      tier: "pro",
      rewardAmountCents: 2000,
    });

    // Fixed amount zeroes member percent discount to prevent stacking
    expect(res.memberPct).toBe(0);
    expect(res.percentDiscountCents).toBe(0);
    expect(res.rewardAmountAppliedCents).toBe(2000);
    expect(res.productSavedCents).toBe(2000);
    expect(res.shippingCents).toBe(1500);
    expect(res.totalCents).toBe(10000 - 2000 + 1500); // 9500

    const computedTotal = res.fixedSubtotalCents - res.percentDiscountCents - res.rewardAmountAppliedCents + res.shippingCents;
    expect(computedTotal).toBe(res.totalCents);
  });

  it("T316/T317: Free shipping promo code zeroes shipping and leaves subtotal intact", () => {
    // Free member with free-shipping promo
    const res = computeStoreOrderTotals({
      subtotalCents: subtotal,
      baseShippingCents: baseShipping,
      tier: "free",
      rewardFreeShipping: true,
    });

    expect(res.shippingWaived).toBe(true);
    expect(res.shippingCents).toBe(0);
    expect(res.percentDiscountCents).toBe(0);
    expect(res.totalCents).toBe(10000); // Subtotal unchanged, shipping zeroed

    const computedTotal = res.fixedSubtotalCents - res.percentDiscountCents - res.rewardAmountAppliedCents + res.shippingCents;
    expect(computedTotal).toBe(res.totalCents);
  });

  it("T318: Fixed amount promo capping at product total", () => {
    // RM 150 discount on RM 100 cart
    const res = computeStoreOrderTotals({
      subtotalCents: subtotal,
      baseShippingCents: baseShipping,
      tier: "free",
      rewardAmountCents: 15000,
    });

    expect(res.rewardAmountAppliedCents).toBe(10000); // Capped at product total
    expect(res.productSavedCents).toBe(10000);
    expect(res.totalCents).toBe(1500); // Only shipping remains
  });
});
