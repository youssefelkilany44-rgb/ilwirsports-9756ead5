import { beforeEach, describe, expect, it, vi } from "vitest";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const BOOST = "22222222-2222-4222-8222-222222222222";
const VARIANT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const fixture = vi.hoisted(() => ({
  rows: {} as Record<string, unknown>,
  errors: {} as Record<string, { message: string; code?: string } | undefined>,
  domainRules: {} as Record<string, Record<string, boolean>>,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      const result = () => ({ data: fixture.rows[table] ?? null, error: fixture.errors[table] ?? null });
      const query = {
        select: () => query,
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

vi.mock("@/lib/hitpay-runtime.server", () => ({
  railEnabled: undefined,
  resolvePaymentRailSettings: async () => ({
    hitpayReady: true,
    whatsappReady: true,
    duitnowReady: true,
    domainRules: fixture.domainRules,
  }),
}));

import { assertOrderRailAllowed, resolveCheckoutRails } from "@/lib/payment-rails.server";

const everyRail = { hitpay: true, whatsapp: true, duitnow: true };
const physical = { id: PRODUCT, title: "Kit", price_cents: 1500, product_kind: "physical", payment_rails: everyRail };

beforeEach(() => {
  fixture.rows = {
    order_entitlements: null,
    order_items: [{ variant_id: VARIANT, quantity: 1 }],
    product_variants: [{ id: VARIANT, product_id: PRODUCT, price_cents: 1500 }],
    products: [physical],
  };
  fixture.errors = {};
  fixture.domainRules = {
    store: { ...everyRail },
    flex_league: { hitpay: true, whatsapp: false, duitnow: true },
    team_league: { ...everyRail },
  };
});

describe("existing order rail resolution fails closed", () => {
  it("honors an intact store order and the disabled Flex WhatsApp switch", async () => {
    await expect(assertOrderRailAllowed(ORDER, "whatsapp")).resolves.toMatchObject({ domain: "store" });
    fixture.rows.order_entitlements = { kind: "flex_entry" };
    await expect(assertOrderRailAllowed(ORDER, "whatsapp")).rejects.toThrow(/rail_not_allowed_for_domain/);
    await expect(assertOrderRailAllowed(ORDER, "duitnow")).resolves.toMatchObject({ domain: "flex_league" });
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
});

describe("store item intersection", () => {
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
