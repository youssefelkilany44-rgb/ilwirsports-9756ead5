import { calculateCommerceQuote, type CommerceQuoteInput } from "@/lib/commerce-quote";

/** Pure kernel canary; does not claim the live campaign configuration is correct. */
export function commercePricingCanary() {
  const input: CommerceQuoteInput = {
    lines: [{ variant_id: "canary-jersey", product_id: "canary-jersey", product_kind: "physical",
      quantity: 3, unit_price_cents: 7900, currency: "MYR", preorder: false }],
    membership: { tier: "pro", welcome_eligible: false },
    product_rules: [{ id: "canary-volume", product_ids: ["canary-jersey"], min_quantity: 3, percent: 10 }],
    shipping: { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" },
    tax_cents: 0,
  };
  const physical = calculateCommerceQuote(input);
  const mixed = calculateCommerceQuote({ ...input, lines: [...input.lines,
    { ...input.lines[0], variant_id: "canary-digital", product_id: "canary-digital", product_kind: "power_up", quantity: 1 }] });
  return {
    physicalCents: physical.grand_total_cents,
    mixedCents: mixed.grand_total_cents,
    ok: physical.grand_total_cents === 21263 && mixed.grand_total_cents === 28768
      && mixed.product_discounts.reduce((sum, d) => sum + d.amount_cents, 0) === 2370
      && mixed.shipping_qualifying_subtotal_cents === 23700,
  };
}

export function hasInvalidInventory(rows: readonly { stock: number; reserved: number }[]) {
  return rows.some(v => !Number.isInteger(v.stock) || !Number.isInteger(v.reserved)
    || v.stock < 0 || v.reserved < 0 || v.reserved > v.stock);
}
