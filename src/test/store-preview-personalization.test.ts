import { describe, expect, it, vi } from "vitest";
import { resolveStorePreviewQuote } from "@/lib/store-preview-quote.server";
import { resolveCommerceQuote } from "@/lib/commerce-quote.server";
import { OBSIDIAN_INPUT_PRESET } from "@/lib/product-personalization";

vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: vi.fn() }));
const variantId = "11111111-1111-4111-8111-111111111111";
const productId = "22222222-2222-4222-8222-222222222222";
const revision = "33333333-3333-4333-8333-333333333333";
const product = { id: productId, slug: "ilwir-obsidian-energy", title: "Obsidian",
  currency: "MYR", product_kind: "physical", preorder: false, status: "draft",
  is_active: false, catalog_visible: false, customer_input_schema: null };
const variant = { id: variantId, product_id: productId, package_id: "package", price_cents: 7900,
  stock: 3, reserved: 0, products: product };
const item = (name = "YUSUF", number = "07", quantity = 1) => ({ variant_id: variantId, quantity,
  customization: { config_revision: revision,
    values: { personalization_mode: "name_number", printed_name: name, player_number: number } } });

function client(overrides: Record<string, any> = {}) {
  const results: Record<string, any> = {
    product_variants: { data: [variant], error: null },
    store_product_input_drafts: { data: [{ product_id: productId, draft: OBSIDIAN_INPUT_PRESET, revision }], error: null },
    store_volume_tiers: { data: [], error: null }, product_bundles: { data: [], error: null },
    store_gwp_offers: { data: null, error: null },
    shipping_rates: { data: { region: "MY", rate_cents: 1700, free_above_cents: 50000, currency: "MYR" }, error: null },
    ...overrides,
  };
  const selected: Record<string, string[]> = {};
  return { selected, rpc: vi.fn(), from: vi.fn((table: string) => {
    if (!(table in results)) throw new Error(`Unexpected read ${table}`);
    const query: any = { then: (resolve: any) => Promise.resolve(results[table]).then(resolve) };
    for (const method of ["in", "eq", "order", "limit", "maybeSingle"]) query[method] = () => query;
    query.select = (projection: string) => {
      (selected[table] ??= []).push(projection);
      return query;
    };
    return query;
  }) };
}

describe("staff preview uses the shared quote contract", () => {
  it("quotes the private draft with included printing and configured shipping, while live refuses it", async () => {
    const db = client();
    const quote = await resolveStorePreviewQuote(db, { items: [item("yusuf")] });
    expect(quote.grand_total_cents).toBe(9600);
    expect(quote.membership_snapshot).toEqual({ tier: "free", welcome_eligible: false });
    expect(quote.lines[0].customization?.values).toMatchObject({ printed_name: "YUSUF", player_number: "07" });
    await expect(resolveCommerceQuote(db, { items: [item()] }, null)).rejects.toThrow("QUOTE_ITEMS_UNAVAILABLE");
  });
  it("rejects stale configuration and invalid print text", async () => {
    await expect(resolveStorePreviewQuote(client(), { items: [{ ...item(), customization: {
      ...item().customization, config_revision: "44444444-4444-4444-8444-444444444444",
    } }] })).rejects.toThrow("QUOTE_LINE_CONFIG_STALE:");
    await expect(resolveStorePreviewQuote(client(), { items: [item("<script>")] })).rejects.toThrow("English letters");
  });
  it("keeps two prints separate and applies stock to their combined demand", async () => {
    const quote = await resolveStorePreviewQuote(client(), { items: [item(), item("ALI", "10", 2)] });
    expect(quote.lines).toHaveLength(2);
    expect(new Set(quote.lines.map((line) => line.line_key)).size).toBe(2);
    await expect(resolveStorePreviewQuote(client(), { items: [item(), item("ALI", "10", 3)] }))
      .rejects.toThrow("QUOTE_INSUFFICIENT_STOCK");
  });
  it("pins configuration and price to the selected version without leaking in a newer draft", async () => {
    const db = client({ store_product_input_drafts: { error: { message: "must not read" } } });
    const quote = await resolveStorePreviewQuote(db, { items: [item()] }, {
      products: [{ ...product, customer_input_schema: { ...OBSIDIAN_INPUT_PRESET, revision } }],
      variants: [{ ...variant, price_cents: 9900 }],
    });
    expect(quote.lines[0].unit_price_cents).toBe(9900);
    expect(db.from).not.toHaveBeenCalledWith("store_product_input_drafts");
  });
  it("reads every capability and package atom needed for preview/live price-and-shipping parity", async () => {
    const db = client();
    await resolveStorePreviewQuote(db, { items: [item()] });
    const columns = db.selected.product_variants?.[0] ?? "";
    for (const field of ["fulfillment_type", "inventory_policy", "delivery_method",
      "billing_model", "payment_policy", "requires_package", "metadata"]) {
      expect(columns, `missing ${field} from the authoritative preview catalogue`).toContain(field);
    }
  });
  it("never quotes an incompatible physical-download capability as shippable merchandise", async () => {
    const badProduct = { ...product, fulfillment_type: "physical", delivery_method: "download" };
    await expect(resolveStorePreviewQuote(client(), { items: [item()] }, {
      products: [{ ...badProduct, customer_input_schema: { ...OBSIDIAN_INPUT_PRESET, revision } }],
      variants: [variant],
    })).rejects.toThrow("QUOTE_ITEMS_UNAVAILABLE");
  });
  it("does not silently fall back to published inputs when the draft read fails", async () => {
    await expect(resolveStorePreviewQuote(client({ store_product_input_drafts: {
      data: null, error: { message: "unavailable" },
    } }), { items: [item()] })).rejects.toThrow("configuration is unavailable");
  });
});
