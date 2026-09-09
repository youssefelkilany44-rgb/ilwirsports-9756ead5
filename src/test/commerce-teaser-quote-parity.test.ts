/**
 * LANE A (MONEY) convergence: the PDP/member teaser math must agree with the
 * authoritative commerce quote down to the cent, and every payable-amount
 * display must route through the single `formatPriceCents` formatter.
 *
 * Defect fixed here: `applyMemberPrice` rounded the discounted PRICE —
 * round(fixed × (1 − pct)) — while the quote engine (and constitution
 * Principle II) rounds the DISCOUNT — round(fixed × pct) — then subtracts.
 * The two disagree by one cent on half-cent edges (105¢ elite: 95 vs 94;
 * 1990¢ pro: 1891 vs 1890), so the PDP teaser could show a member price the
 * quote would never charge.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { applyMemberPrice, formatPriceCents, memberSavingsForCart } from "@/lib/store-pricing";
import { calculateCommerceQuote, type CommerceQuoteInput } from "@/lib/commerce-quote";

const singleDigitalLine = (unit_price_cents: number, tier: CommerceQuoteInput["membership"]["tier"]): CommerceQuoteInput => ({
  lines: [{ variant_id: "boost-m", product_id: "boost", product_kind: "power_up", quantity: 1, unit_price_cents, currency: "MYR", preorder: false }],
  membership: { tier, welcome_eligible: false },
  product_rules: [],
  shipping: null,
  tax_cents: 0,
});

describe("applyMemberPrice is server-exact round(fixed × pct), subtracted", () => {
  it("half-cent edge: 105¢ elite → 94 (discount 11), not 95", () => {
    expect(applyMemberPrice(105, "elite")).toBe(94);
  });

  it("half-cent edge: 1990¢ pro → 1890 (discount 100), not 1891", () => {
    expect(applyMemberPrice(1990, "pro")).toBe(1890);
  });

  it("exact cases are unchanged", () => {
    expect(applyMemberPrice(2900, "pro")).toBe(2755);
    expect(applyMemberPrice(2900, "elite")).toBe(2610);
    expect(applyMemberPrice(2900, "free")).toBe(2900);
    expect(applyMemberPrice(2900, "plus")).toBe(2900);
  });

  it("memberSavingsForCart agrees with the quote engine on the edge", () => {
    // The quote engine pins 1990¢ pro → 100 discount (commerce-quote.test.ts
    // "rounds the discount, not the price on half-cent edges").
    expect(memberSavingsForCart(1990, 0, 0, 0, "pro").memberSavedCents).toBe(100);
    expect(memberSavingsForCart(105, 0, 0, 0, "elite").memberSavedCents).toBe(11);
  });
});

describe("PDP teaser math == quote math on the comparable slice", () => {
  it.each([
    [105, "pro"],
    [105, "elite"],
    [1990, "pro"],
    [1990, "elite"],
    [2900, "pro"],
    [7900, "pro"],
    [7900, "elite"],
  ] as const)("unit %i¢ %s: teaser saving equals the quote order discount", (price, tier) => {
    const quote = calculateCommerceQuote(singleDigitalLine(price, tier));
    const quoteSaving = quote.order_discounts[0]?.amount_cents ?? 0;
    expect(price - applyMemberPrice(price, tier)).toBe(quoteSaving);
  });

  it("free tier: no teaser saving and no quote discount", () => {
    const quote = calculateCommerceQuote(singleDigitalLine(7900, "free"));
    expect(quote.order_discounts).toEqual([]);
    expect(applyMemberPrice(7900, "free")).toBe(7900);
  });
});

describe("payable-amount displays route through formatPriceCents", () => {
  const checkoutSrc = readFileSync(resolve(__dirname, "../components/store/Checkout.tsx"), "utf8");
  const guestSrc = readFileSync(resolve(__dirname, "../routes/checkout.guest.tsx"), "utf8");

  it("Checkout.tsx (incl. sandbox HitPay terminal) has no inline (cents/100).toFixed money formatting", () => {
    expect(checkoutSrc).not.toContain("/ 100).toFixed(2)");
  });

  it("Checkout sandbox terminal renders via the shared formatter", () => {
    expect(checkoutSrc).toContain("fmt(total, currency)");
  });

  it("checkout.guest.tsx has no inline (cents/100).toFixed money formatting", () => {
    expect(guestSrc).not.toContain("/ 100).toFixed(2)");
  });

  it("guest promo amount line renders via the shared formatter", () => {
    expect(guestSrc).toContain("formatPriceCents(appliedReward.amountCents");
  });

  it("formatter output is byte-identical for the same order total", () => {
    expect(formatPriceCents(8505, "MYR")).toBe("MYR 85.05");
    expect(formatPriceCents(8505, "MYR")).toBe(formatPriceCents(8505, "MYR"));
  });
});
