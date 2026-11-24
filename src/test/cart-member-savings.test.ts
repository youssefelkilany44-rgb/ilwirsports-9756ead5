/**
 * Regression guard for the cart "−MYR member discount shown but Total unchanged"
 * bug. The cart must subtract the SAME member-savings number it displays, and
 * that number must mirror the commerce quote engine (`calculateCommerceQuote`,
 * constitution Principle II):
 *   member_pct applies to the fixed subtotal (subtotal − bundle − signup − volume),
 *   never to shipping, never additive (elite 10%, pro 5%, plus/free 0).
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import {
  memberSavingsForCart,
  memberDiscountPct,
  sequenceStoreDiscounts,
  computeMembershipUpsell,
  computeCumulativeOrderSavings,
} from "@/lib/store-pricing";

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

describe("S-D01..S-D07 Discount Sequencing (Spec 006 §9.2)", () => {
  it("S-D01: Cart applies max(welcome, member) with ONE sentence naming the winner", () => {
    // Case 1: Member (Pro 5% = RM 10.00) beats Welcome (0% = RM 0.00)
    const memBeats = sequenceStoreDiscounts({
      subtotalCents: 20000,
      welcomePct: 0,
      tier: "pro",
      currency: "MYR",
    });
    expect(memBeats.winner).toBe("member");
    expect(memBeats.discountCents).toBe(1000);
    expect(memBeats.sentence).toContain("Pro member 5% discount applied");
    expect(memBeats.sentence).toContain("MYR 10.00");

    // Case 2: Welcome (10% = RM 20.00) beats Member (Pro 5% = RM 10.00)
    const welcomeBeats = sequenceStoreDiscounts({
      subtotalCents: 20000,
      welcomePct: 10,
      tier: "pro",
      currency: "MYR",
    });
    expect(welcomeBeats.winner).toBe("welcome");
    expect(welcomeBeats.discountCents).toBe(2000);
    expect(welcomeBeats.sentence).toContain("First-purchase 10% welcome discount applied");
    expect(welcomeBeats.sentence).toContain("MYR 20.00");

    // Case 3 (Control): A basket where member beats welcome must name the member figure
    const eliteVsWelcome = sequenceStoreDiscounts({
      subtotalCents: 25000,
      welcomePct: 5,
      tier: "elite", // 10% = RM 25.00
      currency: "MYR",
    });
    expect(eliteVsWelcome.winner).toBe("member");
    expect(eliteVsWelcome.discountCents).toBe(2500);
    expect(eliteVsWelcome.sentence).toContain("Elite member 10% discount applied");
    expect(eliteVsWelcome.sentence).toContain("MYR 25.00");
  });

  it("S-D02: No upgrade CTA in Cart.tsx or Checkout.tsx", () => {
    const cartSrc = fs.readFileSync("src/components/store/Cart.tsx", "utf8");
    const checkoutSrc = fs.readFileSync("src/components/store/Checkout.tsx", "utf8");

    // Negative control: Neither file should contain the upgrade CTA or cart-member-unlock test id
    expect(cartSrc).not.toContain("cart-member-unlock");
    expect(cartSrc).not.toContain("unlockMemberPrice");
    expect(checkoutSrc).not.toContain("cart-member-unlock");
    expect(checkoutSrc).not.toContain("unlockMemberPrice");
    expect(cartSrc).not.toMatch(/Unlock.*upgrade/i);
    expect(checkoutSrc).not.toMatch(/Unlock.*upgrade/i);
  });

  it("S-D03 & S-D06: Membership upsell on checkout.success computed from real order total", () => {
    // For non-member: RM 200.00 order
    const upsell = computeMembershipUpsell(20000, "MYR", "free", "pro");
    expect(upsell).not.toBeNull();
    // Pro discount is 5% of RM 200 = RM 10.00; Member price = RM 190.00
    expect(upsell!.savingCents).toBe(1000);
    expect(upsell!.memberPriceCents).toBe(19000);
    // RM 29 monthly cost / RM 10 saving = 3 orders to repay
    expect(upsell!.ordersToRepay).toBe(3);
    // S-D06 Negative control: Hypothetical is labelled hypothetical ("would have been", never "you saved")
    expect(upsell!.headline).toContain("Your member price on this order would have been MYR 190.00");
    expect(upsell!.headline).not.toContain("you saved");
    expect(upsell!.subline).toContain("Membership pays for itself in 3 orders.");

    // S-D03 Negative control: Existing paying member receives NO upsell
    expect(computeMembershipUpsell(20000, "MYR", "pro", "pro")).toBeNull();
    expect(computeMembershipUpsell(20000, "MYR", "elite", "pro")).toBeNull();
  });

  it("A23: sandbox/free/unknown paid history and abandoned live checkouts never manufacture member savings", () => {
    const orders = [
      { status: "paid", payment_mode: "sandbox", total_cents: 20000, member_discount_cents: 2000, currency: "MYR" },
      { status: "shipped", payment_mode: "sandbox", total_cents: 30000, member_discount_cents: 3000, currency: "MYR" },
      { status: "delivered", payment_mode: "free", total_cents: 0, member_discount_cents: 2000, currency: "MYR" },
      { status: "paid", payment_mode: null, total_cents: 25000, member_discount_cents: 5000, currency: "MYR" },
      { status: "abandoned", payment_mode: "live", total_cents: 40000, member_discount_cents: 4000, currency: "MYR" },
    ];
    expect(computeCumulativeOrderSavings(orders, "pro")).toBeNull();
    const withLive = [...orders, { status: "paid", payment_mode: "live", total_cents: 9000,
      member_discount_cents: 450, currency: "MYR" }];
    const member = computeCumulativeOrderSavings(withLive, "pro");
    expect(member).toMatchObject({ orderCount: 1, totalSavedCents: 450, isMember: true });
    const nonMember = computeCumulativeOrderSavings(withLive, "free");
    expect(nonMember).toMatchObject({ orderCount: 1, totalSavedCents: 450, isMember: false });
  });

  it("S-D04: Cumulative order savings in /orders", () => {
    // S-D04 Negative control: Zero orders returns null (no RM 0.00 figure)
    expect(computeCumulativeOrderSavings([], "free")).toBeNull();
    expect(computeCumulativeOrderSavings([], "pro")).toBeNull();

    // Member with orders: sum of actual member discounts
    const memberOrders = [
      { status: "paid", payment_mode: "live", total_cents: 19000, member_discount_cents: 1000, currency: "MYR" },
      { status: "delivered", payment_mode: "live", total_cents: 9500, member_discount_cents: 500, currency: "MYR" },
    ];
    const memSavings = computeCumulativeOrderSavings(memberOrders, "pro");
    expect(memSavings).not.toBeNull();
    expect(memSavings!.isMember).toBe(true);
    expect(memSavings!.totalSavedCents).toBe(1500);
    expect(memSavings!.label).toContain("You have saved MYR 15.00 with your Pro membership");

    // Non-member with orders: hypothetical savings
    const guestOrders = [
      { status: "shipped", payment_mode: "live", total_cents: 20000, member_discount_cents: 0, currency: "MYR" },
    ];
    const nonMemSavings = computeCumulativeOrderSavings(guestOrders, "free");
    expect(nonMemSavings).not.toBeNull();
    expect(nonMemSavings!.isMember).toBe(false);
    expect(nonMemSavings!.totalSavedCents).toBe(1000);
    expect(nonMemSavings!.label).toContain("You would have saved MYR 10.00 as a Pro member");
  });
});
