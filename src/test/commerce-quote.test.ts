import { describe, expect, it } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote, type CommerceQuoteInput } from "@/lib/commerce-quote";

const basket = (): CommerceQuoteInput => ({
  lines: [{ variant_id: "jersey-m", product_id: "jersey", product_kind: "physical", quantity: 3, unit_price_cents: 7900, currency: "MYR", preorder: true }],
  membership: { tier: "pro", welcome_eligible: false },
  product_rules: [{ id: "jersey-volume", product_ids: ["jersey"], min_quantity: 3, percent: 10 }],
  shipping: { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" },
  tax_cents: 0,
});

describe("authoritative commerce quote", () => {
  it("prices the returning Pro 3 x RM79 basket at RM212.63", () => {
    const quote = calculateCommerceQuote(basket());
    expect(quote.base_subtotal_cents).toBe(23700);
    expect(quote.product_discounts[0].amount_cents).toBe(2370);
    expect(quote.order_discounts[0].amount_cents).toBe(1067);
    expect(quote.grand_total_cents).toBe(21263);
  });

  it("does not let a digital line receive jersey volume or unlock shipping", () => {
    const input = basket();
    input.lines.push({ ...input.lines[0], variant_id: "boost", product_id: "boost", product_kind: "power_up", quantity: 1, preorder: false });
    const quote = calculateCommerceQuote(input);
    expect(quote.base_subtotal_cents).toBe(31600);
    expect(quote.product_discounts).toEqual([{ rule_id: "jersey-volume", source: "volume", amount_cents: 2370 }]);
    expect(quote.shipping_qualifying_subtotal_cents).toBe(23700);
    expect(quote.shipping_discount_cents).toBe(0);
    expect(quote.grand_total_cents).toBe(28768);
    expect(quote.lines.find((line) => line.product_id === "boost")?.inventory_policy).toBe("digital");
  });

  it("chooses welcome instead of stacking it with Pro", () => {
    const input = basket();
    input.membership.welcome_eligible = true;
    const quote = calculateCommerceQuote(input);
    expect(quote.order_discounts).toEqual([{ rule_id: "welcome:first-purchase", source: "welcome", amount_cents: 2133 }]);
    expect(quote.grand_total_cents).toBe(20197);
  });

  it.each(["free", "plus", "pro", "elite"] as const)("uses one best order benefit for %s", (tier) => {
    for (const welcome of [false, true]) {
      for (const promo of [undefined, { id: "ILWIR10", kind: "percent" as const, value: 10 }, { id: "FLAT", kind: "amount" as const, value: 3000 }, { id: "SHIP", kind: "free_shipping" as const, value: 0 as const }]) {
        const input = basket();
        input.membership = { tier, welcome_eligible: welcome };
        input.promo = promo;
        const quote = calculateCommerceQuote(input);
        expect(quote.order_discounts.length).toBeLessThanOrEqual(1);
        expect(quote.grand_total_cents).toBe(quote.eligible_order_subtotal_cents - quote.order_discounts.reduce((sum, d) => sum + d.amount_cents, 0) + quote.shipping_cents - quote.shipping_discount_cents + quote.tax_cents);
        expect(Number.isInteger(quote.grand_total_cents)).toBe(true);
      }
    }
  });

  it.each([
    { tier: "free", welcome: false, promo: undefined, discount: 0, ship: 1000, total: 22330 },
    { tier: "plus", welcome: false, promo: undefined, discount: 0, ship: 1000, total: 22330 },
    { tier: "pro", welcome: false, promo: undefined, discount: 1067, ship: 1000, total: 21263 },
    { tier: "elite", welcome: false, promo: undefined, discount: 2133, ship: 0, total: 19197 },
    { tier: "free", welcome: true, promo: undefined, discount: 2133, ship: 1000, total: 20197 },
    { tier: "plus", welcome: true, promo: undefined, discount: 2133, ship: 1000, total: 20197 },
    { tier: "pro", welcome: true, promo: undefined, discount: 2133, ship: 1000, total: 20197 },
    { tier: "elite", welcome: true, promo: undefined, discount: 2133, ship: 0, total: 19197 },
    { tier: "free", welcome: false, promo: "percent", discount: 2133, ship: 1000, total: 20197 },
    { tier: "plus", welcome: false, promo: "percent", discount: 2133, ship: 1000, total: 20197 },
    { tier: "pro", welcome: false, promo: "amount", discount: 3000, ship: 1000, total: 19330 },
    { tier: "elite", welcome: false, promo: "amount", discount: 3000, ship: 0, total: 18330 },
  ] as const)("A13 member canonical cents $tier welcome=$welcome promo=$promo -> $total", ({ tier, welcome, promo, discount, ship, total }) => {
    const input = basket();
    input.membership = { tier, welcome_eligible: welcome };
    if (promo === "percent") input.promo = { id: "ILWIR10", kind: "percent", value: 10 };
    if (promo === "amount") input.promo = { id: "FIXED30", kind: "amount", value: 3000 };
    const quote = calculateCommerceQuote(input);
    // Product volume applies once to the same 3 jerseys, then exactly ONE
    // of member / first-purchase / promo wins; shipping is a separate rail.
    expect(quote.base_subtotal_cents).toBe(23700);
    expect(quote.product_discounts).toEqual([{rule_id:"jersey-volume",source:"volume",amount_cents:2370}]);
    expect(quote.eligible_order_subtotal_cents).toBe(21330);
    expect(quote.order_discounts.reduce((sum,d)=>sum+d.amount_cents,0)).toBe(discount);
    expect(quote.payable_shipping_cents).toBe(ship);
    expect(quote.grand_total_cents).toBe(total);
    expect(quote.currency).toBe("MYR");
  });

  it("uses ILWIR10 after product volume, not in addition to Pro", () => {
    const input = basket();
    input.promo = { id: "ILWIR10", kind: "percent", value: 10 };
    expect(calculateCommerceQuote(input).grand_total_cents).toBe(20197);
  });

  it("retains Pro pricing for digital-only without shipping or a stock policy", () => {
    const input = basket();
    input.lines = [{ ...input.lines[0], product_id: "boost", product_kind: "power_up", quantity: 1 }];
    input.shipping = null;
    const quote = calculateCommerceQuote(input);
    expect(quote.shipping_cents).toBe(0);
    expect(quote.grand_total_cents).toBe(7505);
    expect(quote.lines[0].inventory_policy).toBe("digital");
  });

  it("allows an explicit future digital promotion, not a global rule", () => {
    const input = basket();
    input.lines[0].product_kind = "power_up";
    expect(calculateCommerceQuote(input).product_discounts[0].amount_cents).toBe(2370);
    input.product_rules[0].product_ids = [];
    expect(() => calculateCommerceQuote(input)).toThrow("QUOTE_UNSCOPED_OR_INVALID_PRODUCT_RULE");
  });

  it("aggregates sizes for a product and allocates rounding without losing cents", () => {
    const input = basket();
    input.lines = [{ ...input.lines[0], quantity: 1, unit_price_cents: 1990 }, { ...input.lines[0], variant_id: "jersey-l", quantity: 2, unit_price_cents: 1991 }];
    const quote = calculateCommerceQuote(input);
    expect(quote.product_discounts[0].amount_cents).toBe(597);
    expect(quote.lines.reduce((sum, line) => sum + line.product_discount_cents, 0)).toBe(597);
  });

  it("rounds the discount, not the price on half-cent edges", () => {
    const input = basket();
    input.lines[0].quantity = 1;
    input.lines[0].unit_price_cents = 1990;
    expect(calculateCommerceQuote(input).order_discounts[0].amount_cents).toBe(100);
  });

  it("rejects missing shipping, invalid money, duplicates, mixed currencies and fractional quantities", () => {
    const noRate = basket(); noRate.shipping = null;
    expect(() => calculateCommerceQuote(noRate)).toThrow("QUOTE_SHIPPING_UNAVAILABLE");
    for (const price of [-1, NaN, Infinity, 1.1, 2_147_483_648]) {
      const input = basket(); input.lines[0].unit_price_cents = price;
      expect(() => calculateCommerceQuote(input)).toThrow("QUOTE_INVALID_MONEY");
    }
    const duplicate = basket(); duplicate.lines.push({ ...duplicate.lines[0] });
    expect(() => calculateCommerceQuote(duplicate)).toThrow("QUOTE_DUPLICATE_OR_MISSING_VARIANT");
    const mixed = basket(); mixed.lines.push({ ...mixed.lines[0], variant_id: "other", currency: "USD" });
    expect(() => calculateCommerceQuote(mixed)).toThrow("QUOTE_MIXED_CURRENCIES");
    const fractional = basket(); fractional.lines[0].quantity = 1.5;
    expect(() => calculateCommerceQuote(fractional)).toThrow("QUOTE_INVALID_QUANTITY");
  });

  it("caps fixed rewards at the eligible subtotal and never creates negative totals", () => {
    const input = basket(); input.promo = { id: "FLAT", kind: "amount", value: 100000 };
    expect(calculateCommerceQuote(input).grand_total_cents).toBe(1000);
  });

  it("has a stable hash and changes it when the shipping destination changes", async () => {
    const input = basket();
    const first = await hashCommerceQuote(calculateCommerceQuote(input));
    expect((await hashCommerceQuote(calculateCommerceQuote(input))).quote_hash).toBe(first.quote_hash);
    input.shipping!.region = "SG";
    expect((await hashCommerceQuote(calculateCommerceQuote(input))).quote_hash).not.toBe(first.quote_hash);
  });

  it("preserves the hash across JSONB object-key reordering", async () => {
    const quote = calculateCommerceQuote(basket());
    const reordered = Object.fromEntries(Object.entries(quote).reverse()) as typeof quote;
    expect((await hashCommerceQuote(reordered)).quote_hash).toBe((await hashCommerceQuote(quote)).quote_hash);
  });

  it("chooses the better bundle or volume campaign without double-discounting", () => {
    const input = basket();
    input.lines.push({ ...input.lines[0], variant_id: "socks", product_id: "socks", quantity: 1, unit_price_cents: 1000 });
    input.bundle_rules = [{ id: "kit-bundle", product_ids: ["jersey", "socks"], percent: 20 }];
    const quote = calculateCommerceQuote(input);
    expect(quote.product_discounts).toEqual([{ rule_id: "kit-bundle", source: "bundle", amount_cents: 4940 }]);
    expect(quote.lines.reduce((sum, line) => sum + line.product_discount_cents, 0)).toBe(4940);
    input.bundle_rules[0].percent = 5;
    expect(calculateCommerceQuote(input).product_discounts[0].source).toBe("volume");
    input.lines.pop();
    input.bundle_rules[0].percent = 100;
    expect(calculateCommerceQuote(input).product_discounts[0].source).toBe("volume");
  });
});

describe("free product account reward selection",()=>{
 const binding={grant_id:"00000000-0000-4000-8000-000000000001",policy_revision:"00000000-0000-4000-8000-000000000002",effective_policy_revision:"00000000-0000-4000-8000-000000000003",code:"IFR-00000000000040008000000000000001",percent:5 as const,amount_cents:1185};
 it("retains the issued 5% and only binds the reward when it wins",()=>{
  const input=basket();input.product_rules=[];input.free_reward=binding;input.membership={tier:"free",welcome_eligible:true};
  const free=calculateCommerceQuote(input);
  expect(free.order_discounts).toEqual([{source:"welcome",rule_id:"welcome:free-claim:"+binding.grant_id,amount_cents:1185}]);
  const {amount_cents:_,...expected}=binding;expect(free.free_reward).toEqual(expected);
  input.membership={tier:"pro",welcome_eligible:false};
  const tied=calculateCommerceQuote(input);expect(tied.order_discounts[0].source).toBe("member");expect(tied.free_reward).toBeUndefined();
  input.membership={tier:"elite",welcome_eligible:false};
  const larger=calculateCommerceQuote(input);expect(larger.order_discounts[0]).toMatchObject({source:"member",amount_cents:2370});expect(larger.free_reward).toBeUndefined();
 });
 it("never stacks the account reward with a product or promo campaign",()=>{
  const input=basket();input.membership={tier:"free",welcome_eligible:true};input.free_reward=binding;
  expect(calculateCommerceQuote(input).free_reward).toBeUndefined();
  input.product_rules=[];input.promo={id:"promo",kind:"percent",value:7};
  const promo=calculateCommerceQuote(input);expect(promo.order_discounts[0].source).toBe("promo");expect(promo.free_reward).toBeUndefined();
 });
});
