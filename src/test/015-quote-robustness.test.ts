/**
 * Spec 015 T015 (FR-E05) — a misconfigured offer can never block every
 * checkout, and the cart-level refusals are mapped, actionable codes.
 *
 * The old code threw store-wide on an unscoped volume tier
 * (`QUOTE_UNSCOPED_PRODUCT_RULE`) or an unusable gift (`QUOTE_GIFT_UNAVAILABLE`),
 * so one bad admin row took the whole store down. Now the offer is SKIPPED for
 * that quote and the owner is alerted once. Principle II: a skip means the
 * discount is NOT applied, so the price is never lower than the correct total.
 */
import { beforeEach, expect, it, vi } from "vitest";
import { resolveCommerceQuote } from "@/lib/commerce-quote.server";

const membership = vi.hoisted(() => vi.fn());
const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: membership }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins }));
beforeEach(() => {
  membership.mockResolvedValue({ ok: true, tier: "pro" });
  notifyAdmins.mockClear();
});

const RATE = { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" };

function product(extra: Record<string, any> = {}) {
  return {
    id: "p1", slug: "test-product", currency: "MYR", product_kind: "physical", preorder: false,
    is_active: true, status: "published", catalog_visible: true, ...extra,
  };
}

function client(overrides: Record<string, any> = {}) {
  const results: Record<string, any> = {
    product_variants: {
      data: [{ id: "v1", price_cents: 7900, stock: 10, reserved: 0, package_id: null, products: product() }],
      error: null,
    },
    orders: { count: 1, error: null },
    commerce_welcome_claims: { data: null, error: null },
    store_volume_tiers: { data: [], error: null },
    product_bundles: { data: [], error: null },
    store_gwp_offers: { data: null, error: null },
    shipping_rates: { data: RATE, error: null },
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

it("skips an unscoped volume tier instead of failing every checkout", async () => {
  const quote = await resolveCommerceQuote(
    client({ store_volume_tiers: { data: [{ id: "bad", product_id: null, min_qty: 1, discount_pct: 10 }], error: null } }),
    request, null,
  );
  expect(quote.lines).toHaveLength(1);
  expect(quote.product_discounts).toHaveLength(0);
  expect(notifyAdmins).toHaveBeenCalledTimes(1);
});

it("skips a malformed bundle and still prices the cart", async () => {
  const quote = await resolveCommerceQuote(
    client({ product_bundles: { data: [{ id: "b", product_ids: ["p1"], discount_pct: 10 }], error: null } }),
    request, null,
  );
  expect(quote.product_discounts).toHaveLength(0);
  expect(quote.grand_total_cents).toBe(3 * 7900 + 1000);
  expect(notifyAdmins).toHaveBeenCalledTimes(1);
});

it("skips an unusable gift offer and never adds a free line", async () => {
  const quote = await resolveCommerceQuote(
    client({ store_gwp_offers: { data: {
      id: "gift-1", reward_type: "product", threshold_cents: 1, currency: "MYR",
      gift_product_id: null, gift_variant_id: null, gift_variant_rotation: null,
    }, error: null } }),
    request, null,
  );
  expect(quote.lines).toHaveLength(1);
  expect(quote.lines.some((line) => line.gift_offer_id)).toBe(false);
  expect(notifyAdmins).toHaveBeenCalledTimes(1);
});

it("never prices LOWER than the correct total when an offer is skipped (Principle II)", async () => {
  const baseline = await resolveCommerceQuote(client(), request, null);
  const badTier = await resolveCommerceQuote(
    client({ store_volume_tiers: { data: [{ id: "bad", product_id: null }], error: null } }), request, null,
  );
  const badGift = await resolveCommerceQuote(
    client({ store_gwp_offers: { data: {
      id: "gift-1", reward_type: "product", threshold_cents: 1, currency: "MYR",
      gift_product_id: null, gift_variant_id: null, gift_variant_rotation: null,
    }, error: null } }), request, null,
  );
  expect(badTier.grand_total_cents).toBeGreaterThanOrEqual(baseline.grand_total_cents);
  expect(badGift.grand_total_cents).toBeGreaterThanOrEqual(baseline.grand_total_cents);
});

it("maps a mixed-currency cart to QUOTE_MIXED_CURRENCY", async () => {
  const data = [
    { id: "v1", price_cents: 7900, stock: 10, reserved: 0, products: product() },
    { id: "v2", price_cents: 500, stock: 10, reserved: 0, products: product({ id: "p2", slug: "usd", currency: "USD" }) },
  ];
  const error = await resolveCommerceQuote(
    client({ product_variants: { data, error: null } }),
    { items: [{ variant_id: "v1", quantity: 1 }, { variant_id: "v2", quantity: 1 }] }, null,
  ).then(() => null, (e: Error) => e);
  expect(error?.message).toBe("QUOTE_MIXED_CURRENCY");
});

it("maps a zero-total cart to QUOTE_ZERO_TOTAL_USE_FREE_CLAIM", async () => {
  // T084: a SIGNED-OUT zero-total power_up line refuses earlier with
  // QUOTE_SIGN_IN_REQUIRED (boosts are account-bound; free-claim also
  // excludes power_up — see 015-ux-defects). The zero-total mapping itself
  // is pinned here on a signed-in shopper, past the sign-in gate.
  const data = [{ id: "v1", price_cents: 0, stock: 10, reserved: 0,
    products: product({ product_kind: "power_up", price_cents: 0 }) }];
  const error = await resolveCommerceQuote(
    client({ product_variants: { data, error: null } }),
    { items: [{ variant_id: "v1", quantity: 1 }] }, "user-1",
  ).then(() => null, (e: Error) => e);
  expect(error?.message).toBe("QUOTE_ZERO_TOTAL_USE_FREE_CLAIM");
});

it("quotes a configured Singapore rate without treating it as a Malaysian address", async () => {
  const foreignClient = client({shipping_rates: {data: {region: "SG",rate_cents:2200,free_above_cents:null,currency:"MYR"},error:null}});
  const quote = await resolveCommerceQuote(foreignClient,
    {...request, shipping_country: "Singapore"}, null);
  expect(quote.shipping_region).toBe("SG");
  expect(quote.payable_shipping_cents).toBe(2200);
  expect(foreignClient.from).toHaveBeenCalledWith("shipping_rates");
});

it("continues to quote zero Malaysian delivery when the confirmed rate is free", async () => {
  const quote = await resolveCommerceQuote(client({shipping_rates: {data: {region:"MY",rate_cents:0,free_above_cents:null,currency:"MYR"},error:null}}),
    {...request, shipping_country:"Malaysia"}, null);
  expect(quote.payable_shipping_cents).toBe(0);
});

it("maps a missing shipping rate to QUOTE_SHIPPING_UNAVAILABLE", async () => {
  const error = await resolveCommerceQuote(
    client({ shipping_rates: { data: null, error: null } }), request, null,
  ).then(() => null, (e: Error) => e);
  expect(error?.message).toBe("QUOTE_SHIPPING_UNAVAILABLE");
});

it("read-only tax quote suppresses operational notifications without changing price", async () => {
  const bad = { store_volume_tiers: {data:[{id:"bad",product_id:null,min_qty:1,discount_pct:10}],error:null} };
  const preview = await resolveCommerceQuote(client(bad), request, null, undefined, {suppressOfferAlerts:true});
  expect(notifyAdmins).not.toHaveBeenCalled();
  const checkout = await resolveCommerceQuote(client(bad), request, null);
  expect(notifyAdmins).toHaveBeenCalledTimes(1);
  expect(preview).toEqual(checkout);
  expect(preview.tax_cents).toBe(0);
});
