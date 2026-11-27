import { beforeEach, describe, expect, it, vi } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote, type HashedCommerceQuote } from "@/lib/commerce-quote";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const BOOST = "22222222-2222-4222-8222-222222222222";
const VARIANT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER_PRODUCT = "33333333-3333-4333-8333-333333333333";

const fixture = vi.hoisted(() => ({
  rows: {} as Record<string, unknown>,
  errors: {} as Record<string, { message: string; code?: string } | undefined>,
  domainRules: {} as Record<string, Record<string, boolean>>,
  missingRailsColumn: false,
  providerReady: true,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      let columns = "";
      let countRequested = false;
      const result = () => table === "products" && fixture.missingRailsColumn && columns.includes("payment_rails")
        ? { data: null, count: null, error: { code: "42703", message: "column payment_rails does not exist" } }
        : {
            data: fixture.rows[table] ?? null,
            count: countRequested && Array.isArray(fixture.rows[table])
              ? fixture.rows[table].length : null,
            error: fixture.errors[table] ?? null,
          };
      const query = {
        select: (value: string, options?: { count?: string; head?: boolean }) => {
          columns = value;
          countRequested = options?.count === "exact" && options?.head === true;
          return query;
        },
        eq: () => query,
        in: () => Promise.resolve(result()),
        maybeSingle: () => Promise.resolve(result()),
        then: (resolve: (value: ReturnType<typeof result>) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(result()).then(resolve, reject),
      };
      return query;
    },
  },
}));

vi.mock("@/lib/hitpay-runtime.server", async (original) => ({
  ...await original<typeof import("@/lib/hitpay-runtime.server")>(),
  resolvePaymentRailSettings: async () => ({
    hitpayEnabled:true,whatsappEnabled:true,duitnowEnabled:true,
    hitpayReady: fixture.providerReady,whatsappReady: fixture.providerReady,duitnowReady: fixture.providerReady,
    hitpayConfigured:true,whatsappConfigured:true,duitnowConfigured:true,
    domainRules: {...fixture.domainRules,memberships:{hitpay:true,whatsapp:false,duitnow:false},boosts:{hitpay:true,whatsapp:false,duitnow:false}},
  }),
}));

import { assertCheckoutRailAllowed, assertOrderRailAllowed, resolveCheckoutRails } from "@/lib/payment-rails.server";

const everyRail = { hitpay: true, whatsapp: true, duitnow: true };
const physical = { id: PRODUCT, title: "Kit", price_cents: 1500, product_kind: "physical", payment_rails: everyRail };

async function quoteFor(kind: "physical" | "power_up", price: number): Promise<HashedCommerceQuote> {
  return hashCommerceQuote(calculateCommerceQuote({
    lines: [{ variant_id: VARIANT, product_id: PRODUCT, product_kind: kind,
      delivery_method: kind === "power_up" ? "account_unlock" : "shipping",
      quantity: 1, unit_price_cents: price, currency: "MYR", preorder: false }],
    membership: { tier: "free", welcome_eligible: false }, product_rules: [],
    shipping: kind === "physical" ? { region: "MY", rate_cents: 0, free_above_cents: null, currency: "MYR" } : null,
    tax_cents: 0,
  }));
}

function quotedOrder(quote: HashedCommerceQuote) {
  return { id: ORDER, user_id: "44444444-4444-4444-8444-444444444444", status: "pending", payment_mode:"live", total_cents: quote.grand_total_cents,
    currency: "MYR", guest_expires_at: null, reservation_expires_at: "2099-01-01T00:00:00Z", reservation_released: false, commerce_quote: quote };
}

beforeEach(async () => {
  fixture.rows = {
    orders: quotedOrder(await quoteFor("physical", 1500)),
    order_entitlements: null,
    order_items: [{ variant_id: VARIANT, quantity: 1, unit_price_cents: 1500 }],
    product_variants: [{ id: VARIANT, product_id: PRODUCT, price_cents: 1500 }],
    products: [physical],
  };
  fixture.errors = {};
  fixture.missingRailsColumn = false;
  fixture.providerReady = true;
  fixture.domainRules = {
    store: { ...everyRail },
    flex_league: { hitpay: true, whatsapp: false, duitnow: true },
    team_league: { ...everyRail },
  };
});

describe("existing order rail resolution fails closed", () => {
  it("honors an intact store order and the disabled Flex WhatsApp switch", async () => {
    await expect(assertOrderRailAllowed(ORDER, "whatsapp")).resolves.toMatchObject({ domain: "store" });
    fixture.rows.order_entitlements = { kind: "flex_entry", target_id: "55555555-5555-4555-8555-555555555555",
      user_id: "44444444-4444-4444-8444-444444444444", amount_cents: 1500, currency: "MYR", state: "pending",
      competition_season_id: "55555555-5555-4555-8555-555555555555", competition_league_id: "66666666-6666-4666-8666-666666666666" };
    fixture.rows.league_seasons = { id: "55555555-5555-4555-8555-555555555555", league_id: "66666666-6666-4666-8666-666666666666" };
    fixture.rows.order_items = []; // Legitimate Flex entry is entitlement-only.
    await expect(assertOrderRailAllowed(ORDER, "whatsapp")).rejects.toThrow(/rail_not_allowed_for_domain/);
    await expect(assertOrderRailAllowed(ORDER, "duitnow")).resolves.toMatchObject({ domain: "flex_league" });
  });

  it("quarantines a mixed Flex entitlement and merchandise order before offering any competition rail", async () => {
    fixture.rows.order_entitlements = {
      kind: "flex_entry", target_id: "55555555-5555-4555-8555-555555555555",
      user_id: "44444444-4444-4444-8444-444444444444", amount_cents: 1500, currency: "MYR", state: "pending",
      competition_season_id: "55555555-5555-4555-8555-555555555555",
      competition_league_id: "66666666-6666-4666-8666-666666666666",
    };
    fixture.rows.league_seasons = {
      id: "55555555-5555-4555-8555-555555555555",
      league_id: "66666666-6666-4666-8666-666666666666",
    };
    // A corrupt or historical mixed order must never be routed through Flex-only
    // payment rules, even when its entitlement/payment amount looks valid.
    await expect(assertOrderRailAllowed(ORDER, "duitnow"))
      .rejects.toThrow(/rail_resolution_failed.*mixed.*merchandise/i);
  });

  it("refuses entitlement payment when the item count is unverified", async () => {
    fixture.rows.order_entitlements = {
      kind: "flex_entry", target_id: "55555555-5555-4555-8555-555555555555",
      user_id: "44444444-4444-4444-8444-444444444444", amount_cents: 1500, currency: "MYR", state: "pending",
      competition_season_id: "55555555-5555-4555-8555-555555555555",
      competition_league_id: "66666666-6666-4666-8666-666666666666",
    };
    fixture.rows.order_items = null;
    await expect(assertOrderRailAllowed(ORDER, "hitpay"))
      .rejects.toThrow(/rail_resolution_failed.*item classification/i);
  });

  it.each(["order_entitlements", "order_items", "product_variants", "products"])(
    "refuses a payment when reading %s fails",
    async (table) => {
      fixture.errors[table] = { message: `${table} unavailable`, code: "XX000" };
      await expect(assertOrderRailAllowed(ORDER, "whatsapp")).rejects.toThrow(/rail_resolution_failed/);
    },
  );

  it.each(["product_variants", "products"])(
    "refuses an order when a requested %s row cannot be found",
    async (table) => {
      fixture.rows[table] = [];
      await expect(assertOrderRailAllowed(ORDER, "whatsapp")).rejects.toThrow(/rail_resolution_failed|not_found|unresolved/i);
    },
  );

  it("refuses an existing order with no usable line items", async () => {
    fixture.rows.order_items = [];
    await expect(assertOrderRailAllowed(ORDER, "whatsapp")).rejects.toThrow();
    fixture.rows.order_items = [{ variant_id: null, quantity: 1 }];
    await expect(assertOrderRailAllowed(ORDER, "whatsapp")).rejects.toThrow();
  });

  it("uses the paid order's frozen price when a power-up is later made free in the catalog", async () => {
    fixture.rows.orders = quotedOrder(await quoteFor("power_up", 500));
    fixture.rows.order_items = [{ variant_id: VARIANT, quantity: 1, unit_price_cents: 500 }];
    fixture.rows.product_variants = [{ id: VARIANT, product_id: PRODUCT, price_cents: 0 }];
    fixture.rows.products = [{ ...physical, price_cents: 0, product_kind: "power_up" }];
    await expect(assertOrderRailAllowed(ORDER, "hitpay")).resolves.toMatchObject({ domain: "store", resolved: { free: false, rails: ["hitpay"] } });
    await expect(assertOrderRailAllowed(ORDER, "whatsapp")).rejects.toThrow();
  });
});

describe("store item intersection", () => {
  it("keeps product/global selections visible when Sandbox or Live checkout cannot yet accept money", async () => {
    fixture.providerReady = false;
    fixture.rows.products = [{ ...physical, payment_rails: { hitpay: true, whatsapp: true, duitnow: false } }];
    const result = await resolveCheckoutRails({ domain: "store", items: [{ product_id: PRODUCT }] });
    expect(result.rails).toEqual([]);
    expect(result.selected_rails).toEqual(["hitpay", "whatsapp"]);
    await expect(assertCheckoutRailAllowed(
      { domain: "store", rail: "whatsapp", items: [{ product_id: PRODUCT, quantity: 1 }] },
    )).rejects.toThrow();
  });

  it("allows explicit public discovery without items", async () => {
    await expect(resolveCheckoutRails({ domain: "store", items: [] })).resolves.toMatchObject({
      rails: ["hitpay", "whatsapp", "duitnow"], free: false,
    });
  });

  it("refuses a line whose explicit product disagrees with its variant", async () => {
    fixture.rows.products = [physical, { ...physical, id: OTHER_PRODUCT }];
    await expect(resolveCheckoutRails({ domain: "store", items: [{ product_id: OTHER_PRODUCT, variant_id: VARIANT }] })).rejects.toThrow();
  });

  it("refuses missing identity, invalid quantity and invalid price instead of treating them as free", async () => {
    await expect(resolveCheckoutRails({ domain: "store", items: [{ quantity: 1 }] })).rejects.toThrow();
    await expect(resolveCheckoutRails({ domain: "store", items: [{ product_id: PRODUCT, quantity: 0 }] })).rejects.toThrow();
    fixture.rows.products = [{ ...physical, price_cents: null }];
    await expect(resolveCheckoutRails({ domain: "store", items: [{ product_id: PRODUCT }] })).rejects.toThrow();
    fixture.rows.products = [{ ...physical, price_cents: -1 }];
    await expect(resolveCheckoutRails({ domain: "store", items: [{ product_id: PRODUCT }] })).rejects.toThrow();
  });

  it("fails closed when the product rail column is unavailable, even if the old fallback query could return rows", async () => {
    fixture.missingRailsColumn = true;
    await expect(resolveCheckoutRails({ domain: "store", items: [{ product_id: PRODUCT }] })).rejects.toThrow(/rail_resolution_failed/);
  });

  it("allows the free-claim path for a verified free item", async () => {
    fixture.rows.products = [{ ...physical, price_cents: 0 }];
    await expect(resolveCheckoutRails({ domain: "store", items: [{ product_id: PRODUCT }] })).resolves.toEqual({
      rails: [], limited_by: [], free: true,
    });
  });

  it("ignores free items when intersecting a paid power-up's HitPay-only rails", async () => {
    fixture.rows.products = [
      { ...physical, price_cents: 0, payment_rails: { hitpay: false, whatsapp: true, duitnow: true } },
      { id: BOOST, title: "Boost", price_cents: 500, product_kind: "power_up", payment_rails: everyRail },
    ];
    const result = await resolveCheckoutRails({ domain: "store", items: [{ product_id: PRODUCT }, { product_id: BOOST }] });
    expect(result.free).toBe(false);
    expect(result.rails).toEqual(["hitpay"]);
    expect(result.limited_by.map((item) => item.product_id)).toEqual([BOOST]);
  });
});
