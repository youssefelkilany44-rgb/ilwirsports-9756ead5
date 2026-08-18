/**
 * Regression guard for the cart "−MYR member discount shown but Total unchanged"
 * bug. The cart must subtract the SAME member-savings number it displays, and
 * that number must mirror the `orders_recompute_totals` trigger:
 *   member_pct applies to the fixed subtotal (subtotal − bundle − signup − volume),
 *   never to shipping, never additive (elite 10%, pro 5%, plus/free 0).
 */
import { describe, it, expect } from "vitest";
import { memberSavingsForCart, memberDiscountPct } from "@/lib/store-pricing";

describe("memberSavingsForCart", () => {
  it("Pro member: 5% of a RM29.00 power-up cart = RM1.45 (the exact reported case)", () => {
    const { fixedSubtotalCents, memberSavedCents } = memberSavingsForCart(2900, 0, 0, 0, "pro");
    expect(fixedSubtotalCents).toBe(2900);
    expect(memberSavedCents).toBe(145);
    // The number shown === the number the cart subtracts → Total = 2900 − 145 = 2755.
    expect(2900 - memberSavedCents).toBe(2755);
  });

  it("Elite member: 10% saving", () => {
    const { memberSavedCents } = memberSavingsForCart(2900, 0, 0, 0, "elite");
    expect(memberSavedCents).toBe(290);
  });

  it("Free and Plus tiers save nothing (no discount teaser value)", () => {
    expect(memberSavingsForCart(2900, 0, 0, 0, "free").memberSavedCents).toBe(0);
    expect(memberSavingsForCart(2900, 0, 0, 0, "plus").memberSavedCents).toBe(0);
    expect(memberDiscountPct("free")).toBe(0);
    expect(memberDiscountPct("plus")).toBe(0);
  });

  it("member_pct applies to the FIXED subtotal, after bundle/signup/volume (never on the raw subtotal)", () => {
    // RM50 subtotal, RM10 bundle off → fixed RM40; Pro 5% of RM40 = RM2.00 (not RM2.50).
    const { fixedSubtotalCents, memberSavedCents } = memberSavingsForCart(5000, 1000, 0, 0, "pro");
    expect(fixedSubtotalCents).toBe(4000);
    expect(memberSavedCents).toBe(200);
  });

  it("stacks all three prior discounts before applying member_pct", () => {
    // 10000 − 1000 bundle − 500 signup − 500 volume = 8000 fixed; Elite 10% = 800.
    const { fixedSubtotalCents, memberSavedCents } = memberSavingsForCart(10000, 1000, 500, 500, "elite");
    expect(fixedSubtotalCents).toBe(8000);
    expect(memberSavedCents).toBe(800);
  });

  it("never goes negative when discounts exceed the subtotal", () => {
    const { fixedSubtotalCents, memberSavedCents } = memberSavingsForCart(1000, 900, 900, 900, "pro");
    expect(fixedSubtotalCents).toBe(0);
    expect(memberSavedCents).toBe(0);
  });

  it("tolerates undefined/NaN-ish discount inputs (treats them as zero)", () => {
    const { memberSavedCents } = memberSavingsForCart(
      2000,
      undefined as unknown as number,
      undefined as unknown as number,
      undefined as unknown as number,
      "pro",
    );
    expect(memberSavedCents).toBe(100);
  });
});
