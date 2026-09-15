import { beforeEach, expect, it, vi } from "vitest";
import { resolveCommerceQuote, persistCommerceQuote } from "@/lib/commerce-quote.server";

const membership = vi.hoisted(() => vi.fn());
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: membership }));
beforeEach(() => membership.mockResolvedValue({ ok: true, tier: "pro" }));

function client(overrides: Record<string, any> = {}) {
  const results: Record<string, any> = {
    product_variants: { data: [{ id: "v1", price_cents: 7900, stock: 10, reserved: 0, products: {
      id: "p1", slug: "test-product", currency: "MYR", product_kind: "physical", preorder: false,
      is_active: true, status: "published", catalog_visible: true,
    } }], error: null },
    orders: { count: 1, error: null }, commerce_welcome_claims: { data: null, error: null },
    store_volume_tiers: { data: [{ id: "volume", product_id: "p1", min_qty: 3, discount_pct: 10 }], error: null },
    product_bundles: { data: [], error: null }, store_gwp_offers: { data: null, error: null },
    shipping_rates: { data: { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" }, error: null },
    ...overrides,
  };
  const from = vi.fn((table: string) => {
    if (!(table in results)) throw new Error(`Unexpected table ${table}`);
    const query: any = { then: (resolve: any) => Promise.resolve(results[table]).then(resolve) };
    for (const method of ["select", "in", "eq", "order", "limit", "maybeSingle"]) query[method] = () => query;
    return query;
  });
  return { from, rpc: vi.fn() };
}
const request = { items: [{ variant_id: "v1", quantity: 3 }], shipping_country: "MY" };

it("resolves returning Pro prices from database rows rather than client prices", async () => {
  const quote = await resolveCommerceQuote(client(), request, "user-1");
  expect(quote.grand_total_cents).toBe(21263); expect(quote.membership_snapshot.welcome_eligible).toBe(false);
});
it.each(["product_variants", "orders", "commerce_welcome_claims", "store_volume_tiers", "product_bundles", "store_gwp_offers", "shipping_rates"])("fails closed on %s read errors", async (table) => {
  await expect(resolveCommerceQuote(client({ [table]: { data: null, count: null, error: { message: "denied" } } }), request, "user-1")).rejects.toThrow("QUOTE_READ_FAILED");
});
it("does not treat failed membership lookup as free membership", async () => {
  membership.mockResolvedValue({ ok: false, reason: "database offline" });
  try {
    await resolveCommerceQuote(client(), request, "user-1");
    throw new Error("expected quote resolution to refuse pricing");
  } catch (error) {
    expect(error).toMatchObject({
      message: "QUOTE_MEMBERSHIP_UNAVAILABLE",
      code: "QUOTE_MEMBERSHIP_UNAVAILABLE",
      reason: "database offline",
    });
  }
});
it("refuses the unscoped legacy volume campaign", async () => {
  await expect(resolveCommerceQuote(client({ store_volume_tiers: { data: [{ product_id: null }], error: null } }), request, null)).rejects.toThrow("QUOTE_UNSCOPED");
});
it("does not grant welcome again while another order holds its claim", async () => {
  const quote = await resolveCommerceQuote(client({ orders: { count: 0, error: null }, commerce_welcome_claims: { data: { order_id: "other" }, error: null } }), request, "user-1");
  expect(quote.membership_snapshot.welcome_eligible).toBe(false);
});
it("refuses a persistence RPC failure or mismatched read-back hash", async () => {
  const quote = await resolveCommerceQuote(client(), request, "user-1");
  const db = client(); db.rpc.mockResolvedValueOnce({ error: { message: "denied" } })
    .mockResolvedValueOnce({ data: { quote_hash: "wrong" }, error: null })
    .mockResolvedValueOnce({ data: quote, error: null });
  await expect(persistCommerceQuote(db, "order", quote)).rejects.toThrow("QUOTE_PERSISTENCE_FAILED");
  await expect(persistCommerceQuote(db, "order", quote)).rejects.toThrow("QUOTE_PERSISTENCE_FAILED");
  await expect(persistCommerceQuote(db, "order", quote)).resolves.toBeUndefined();
});
