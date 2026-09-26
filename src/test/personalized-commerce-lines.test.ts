import { describe, expect, it } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote, type CommerceQuoteInput } from "@/lib/commerce-quote";
import { cartRowsToQuoteItems } from "@/lib/commerce-line-request";

const line = (name: string, number: string, key: string) => ({
  variant_id: "11111111-1111-1111-1111-111111111111",
  product_id: "22222222-2222-2222-2222-222222222222",
  product_kind: "physical" as const,
  quantity: 1,
  unit_price_cents: 9900,
  currency: "MYR",
  preorder: false,
  line_key: key,
  customization: {
    schema_version: 1 as const,
    config_revision: "33333333-3333-3333-3333-333333333333",
    values: { personalization_mode: "name_number", printed_name: name, player_number: number },
    display: [
      { id: "printed_name", label: "Printed player name", value: name },
      { id: "player_number", label: "Player number", value: number },
    ],
    restock_policy: "blank_only_v1" as const,
  },
});

const input = (): CommerceQuoteInput => ({
  lines: [line("YUSUF", "07", "a".repeat(64)), line("ALI", "10", "b".repeat(64))],
  membership: { tier: "free", welcome_eligible: false },
  product_rules: [{ id: "volume", product_ids: ["22222222-2222-2222-2222-222222222222"], min_quantity: 2, percent: 10 }],
  shipping: { region: "MY", rate_cents: 500, free_above_cents: null, currency: "MYR" },
  tax_cents: 0,
});

describe("personalized quote line identity", () => {
  it("transports two cart rows for one SKU without merging or trusting their display labels", () => {
    const rows = input().lines.map((item) => ({
      variant_id: item.variant_id, quantity: item.quantity,
      customer_input_snapshot: item.customization,
    }));
    expect(cartRowsToQuoteItems(rows)).toEqual([
      { variant_id: rows[0].variant_id, quantity: 1, customization: {
        config_revision: rows[0].customer_input_snapshot?.config_revision,
        values: rows[0].customer_input_snapshot?.values,
      } },
      { variant_id: rows[1].variant_id, quantity: 1, customization: {
        config_revision: rows[1].customer_input_snapshot?.config_revision,
        values: rows[1].customer_input_snapshot?.values,
      } },
    ]);
  });
  it("keeps two printed kits on one SKU separate while pricing volume and stock quantity together", () => {
    const quote = calculateCommerceQuote(input());
    expect(quote.quote_version).toBe("2026-09-27.2");
    expect(quote.lines).toHaveLength(2);
    expect(quote.lines.map((item) => item.customization?.values.printed_name)).toEqual(["YUSUF", "ALI"]);
    expect(quote.lines.reduce((sum, item) => sum + item.quantity, 0)).toBe(2);
    expect(quote.product_discounts).toEqual([{ rule_id: "volume", source: "volume", amount_cents: 1980 }]);
    expect(quote.grand_total_cents).toBe(18320);
  });

  it("rejects a repeated line identity but preserves the existing plain quote version", () => {
    const repeated = input();
    repeated.lines[1] = { ...repeated.lines[0] };
    expect(() => calculateCommerceQuote(repeated)).toThrow("QUOTE_DUPLICATE_OR_MISSING_VARIANT");
    const plain = input();
    plain.lines = [{ ...plain.lines[0], line_key: undefined, customization: undefined }];
    expect(calculateCommerceQuote(plain).quote_version).toBe("2026-09-06.1");
  });

  it("changes the frozen quote hash when the printed value changes", async () => {
    const first = await hashCommerceQuote(calculateCommerceQuote(input()));
    const changed = input();
    changed.lines[1] = line("ALI", "11", "c".repeat(64));
    const second = await hashCommerceQuote(calculateCommerceQuote(changed));
    expect(second.quote_hash).not.toBe(first.quote_hash);
  });
});
