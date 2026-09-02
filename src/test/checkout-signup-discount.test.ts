/**
 * The checkout summary omitted the first-purchase welcome discount.
 *
 * `orders.functions.ts` computes it server-side and writes
 * `signup_discount_cents` / `signup_discount_pct` onto the order, and the DB
 * totals trigger charges accordingly. `Checkout.tsx` built its preview with
 * `computeStoreOrderTotals` but never passed `signupCents`, and its own
 * `normalizeLive` dropped the field from `getCart` entirely — so a first-time
 * buyer was quoted a total higher than the amount actually charged, with no
 * line explaining the difference. TestSprite and source review both flagged it.
 *
 * These assertions run the real pricing function rather than matching source
 * text, so they quantify the defect: the gap is exactly the signup discount.
 */
import { describe, expect, it } from "vitest";
import { computeStoreOrderTotals } from "@/lib/store-pricing";

const SUBTOTAL = 19600; // RM196.00 — the basket in the reported case
const SHIPPING = 1000;
const SIGNUP_PCT = 10;
const SIGNUP_CENTS = Math.round((SUBTOTAL * SIGNUP_PCT) / 100); // RM19.60

const base = {
  subtotalCents: SUBTOTAL,
  baseShippingCents: SHIPPING,
  rewardPercent: 0,
  rewardAmountCents: 0,
  rewardFreeShipping: false,
} as const;

describe("checkout totals — first-purchase welcome discount", () => {
  it("control: the pricing function is reachable and prices a plain free-tier basket", () => {
    const t = computeStoreOrderTotals({ ...base, tier: "free" });
    expect(t.totalCents).toBe(SUBTOTAL + SHIPPING);
  });

  it("applies the signup discount to a free-tier first-time buyer", () => {
    const t = computeStoreOrderTotals({ ...base, tier: "free", signupCents: SIGNUP_CENTS });
    expect(t.totalCents).toBe(SUBTOTAL - SIGNUP_CENTS + SHIPPING);
  });

  // The defect, quantified. Omitting signupCents is not a rounding difference.
  it("omitting signupCents overstates the total by exactly the discount", () => {
    const withIt = computeStoreOrderTotals({ ...base, tier: "free", signupCents: SIGNUP_CENTS });
    const without = computeStoreOrderTotals({ ...base, tier: "free" });
    expect(without.totalCents - withIt.totalCents).toBe(SIGNUP_CENTS);
    expect(SIGNUP_CENTS).toBe(1960);
  });

  it("reduces the fixed subtotal the member percentage is applied to", () => {
    // Order of operations matters: the member percentage applies to the subtotal
    // AFTER the signup discount, never additively on the raw subtotal.
    const t = computeStoreOrderTotals({ ...base, tier: "pro", signupCents: SIGNUP_CENTS });
    expect(t.fixedSubtotalCents).toBe(SUBTOTAL - SIGNUP_CENTS);
    expect(t.percentDiscountCents).toBe(Math.round((SUBTOTAL - SIGNUP_CENTS) * 5) / 100);
  });

  it("stacks with a bundle discount without double-counting", () => {
    const BUNDLE = 500;
    const t = computeStoreOrderTotals({
      ...base,
      tier: "free",
      signupCents: SIGNUP_CENTS,
      bundleCents: BUNDLE,
    });
    expect(t.fixedSubtotalCents).toBe(SUBTOTAL - SIGNUP_CENTS - BUNDLE);
  });

  it("never drives the product total below zero", () => {
    const t = computeStoreOrderTotals({
      ...base,
      subtotalCents: 1000,
      tier: "free",
      signupCents: 999999,
    });
    expect(t.fixedSubtotalCents).toBe(0);
    expect(t.totalCents).toBeGreaterThanOrEqual(0);
  });
});
