/**
 * Phase E Task 5 — the bag preview must agree with the money quote on shipping.
 *
 * THE DEFECT: `getCart` computed `allDigital` as
 * `every(product_kind === "power_up")`, so a `digital_download`-only bag
 * previewed a shipping charge. The authoritative quote
 * (`commerce-quote.ts`) filters with `commerceLineRequiresShipping` and
 * charges nothing — preview vs checkout disagreed on the money surface
 * (preview only; no overcharge). The fix asks `resolveCapabilities(kind)`
 * — never another string in an equality test.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { resolveCapabilities } from "@/lib/product-capabilities";
import { calculateCommerceQuote } from "@/lib/commerce-quote";

const cartHarness = vi.hoisted(() => ({
  getCartHandler: null as null | ((args: { context: unknown }) => Promise<any>),
  adminQueries: [] as Array<{ table: string; fields: string }>,
  holdItems:null as Promise<void>|null,
  rowsReturned: [] as Array<{ table: string; data: unknown }>,
  products: [] as Array<Record<string, unknown> | null>,
  omitProductField: null as string | null,
  shippingRates: [{ region: "MY", rate_cents: 1000, free_above_cents: null, currency: "MYR" }] as Array<Record<string, unknown>> | null,
  shippingReadError: null as string | null,
  bundleRows: [] as Array<Record<string, unknown>> | null,
  bundleReadError: null as string | null,
  paidCount: 1 as number | null,
  paidReadError: null as string | null,
  welcomeClaim: null as null | { order_id: string },
  welcomeReadError: null as string | null,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder: any = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => {
        builder.__handler = handler;
        cartHarness.getCartHandler = handler as typeof cartHarness.getCartHandler;
        return builder;
      },
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (name:string) => { if(name!=="commerce_free_reward_quote_v1") throw Error("unexpected RPC "+name); return {data:{status:"none",amount_cents:0},error:null}; },
    from: (table: string) => {
      const query: any = { fields: "" };
      query.select = (fields: string) => {
        query.fields = fields;
        cartHarness.adminQueries.push({ table, fields });
        return query;
      };
      query.eq = () => query;
      query.order = () => query;
      query.limit = () => query;
      query.then = (resolve: (value: unknown) => unknown) => {
        const nestedProjection = query.fields.match(/products:product_id\([^)]*\)/)?.[0] ?? "";
        const selected = nestedProjection.slice(nestedProjection.indexOf("(") + 1, -1).split(/,\s*/);
        const data = table === "cart_items"
          ? cartHarness.products.map((product, index) => ({
              id: `line-${index}`,
              quantity: 1,
              product_variants: { price_cents: 1000, products: product === null ? null : Object.fromEntries(
                Object.entries(product).filter(([key]) => key !== cartHarness.omitProductField && (selected.includes(key) || key === "id" || key === "price_cents" || key === "currency" || key === "title" || key === "slug" || key === "product_images")),
              ) },
            }))
          : table === "shipping_rates" ? cartHarness.shippingRates
          : table === "product_bundles" ? cartHarness.bundleRows
          : [];
        const error = table === "shipping_rates" ? cartHarness.shippingReadError
          : table === "product_bundles" ? cartHarness.bundleReadError : null;
        cartHarness.rowsReturned.push({ table, data });
        if(table==="commerce_welcome_blocking_orders_v1") return Promise.resolve({count:cartHarness.paidCount,error:cartHarness.paidReadError?{message:cartHarness.paidReadError}:null}).then(resolve);
        const reply={data,error:error?{message:error}:null};
        return (table==="cart_items"&&cartHarness.holdItems?cartHarness.holdItems.then(()=>reply):Promise.resolve(reply)).then(resolve);
      };
      query.maybeSingle = async () => table==="commerce_welcome_claims"
        ? {data:cartHarness.welcomeClaim,error:cartHarness.welcomeReadError?{message:cartHarness.welcomeReadError}:null}
        : { data: { id: "cart-a" }, error: null };
      return query;
    },
  },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { getCart } from "@/lib/cart.functions";

/** Mirrors the fixed `allDigital` predicate in `getCart` (cart.functions.ts). */
const product = (overrides: Record<string, unknown> = {}) => ({
  id: "product-a",
  price_cents: 1000,
  currency: "MYR",
  is_active: true,
  status: "published",
  catalog_visible: true,
  ...overrides,
});

async function preview(products: Array<Record<string, unknown> | null>, overrides: {
  shippingRates?: Array<Record<string, unknown>> | null;
  shippingReadError?: string | null;
  bundleRows?: Array<Record<string, unknown>> | null;
  bundleReadError?: string | null;
  paidCount?: number | null;
  paidReadError?: string | null;
  welcomeClaim?: { order_id: string } | null;
  welcomeReadError?: string | null;
} = {}) {
  cartHarness.products = products;
  cartHarness.shippingRates = overrides.shippingRates === undefined
    ? [{ region: "MY", rate_cents: 1000, free_above_cents: null, currency: "MYR" }]
    : overrides.shippingRates;
  cartHarness.shippingReadError = overrides.shippingReadError ?? null;
  cartHarness.bundleRows = overrides.bundleRows === undefined ? [] : overrides.bundleRows;
  cartHarness.bundleReadError = overrides.bundleReadError ?? null;
  cartHarness.paidCount = overrides.paidCount === undefined ? 1 : overrides.paidCount;
  cartHarness.paidReadError = overrides.paidReadError ?? null;
  cartHarness.welcomeClaim = overrides.welcomeClaim ?? null;
  cartHarness.welcomeReadError = overrides.welcomeReadError ?? null;
  cartHarness.adminQueries = [];
  cartHarness.rowsReturned = [];
  const context: any = {
    userId: "user-a",
    supabase: {
      from: (table: string) => {
        const query: any = { select: () => query, eq: () => query, in: () => query, insert: () => query };
        query.maybeSingle = async () => table === "commerce_welcome_claims"
          ? { data: cartHarness.welcomeClaim, error: cartHarness.welcomeReadError ? { message: cartHarness.welcomeReadError } : null }
          : { data: { id: "cart-a" }, error: null };
        query.single = async () => ({ data: { id: "cart-a" }, error: null });
        query.then = (resolve: (value: unknown) => unknown) =>
          Promise.resolve(table === "orders"
            ? { count: cartHarness.paidCount, error: cartHarness.paidReadError ? { message: cartHarness.paidReadError } : null }
            : { count: 1, error: null }).then(resolve);
        return query;
      },
    },
  };
  return (getCart as any).__handler({ context });
}

describe("getCart capability projections drive the real preview", () => {
  it("projects every capability atom and preorder on the real cart_items read", async () => {
    await preview([product({
      product_kind: "physical",
      preorder: true,
      fulfillment_type: "physical",
      inventory_policy: "preorder",
      delivery_method: "shipping",
      billing_model: "one_time",
      payment_policy: "external_provider",
    })]);
    const cartRead = cartHarness.adminQueries.find((query) => query.table === "cart_items");
    expect(cartRead?.fields).toMatch(/preorder/);
    expect(cartRead?.fields).toMatch(/fulfillment_type/);
    expect(cartRead?.fields).toMatch(/inventory_policy/);
    expect(cartRead?.fields).toMatch(/delivery_method/);
    expect(cartRead?.fields).toMatch(/billing_model/);
    expect(cartRead?.fields).toMatch(/payment_policy/);
  });

  it.each([
    ["physical", { product_kind: "physical" }, 1000, false],
    ["digital default", { product_kind: "digital_download" }, 0, true],
    ["valid physical no-shipping override", {
      product_kind: "physical", fulfillment_type: "physical", inventory_policy: "finite",
      delivery_method: "none", billing_model: "one_time", payment_policy: "external_provider",
    }, 0, true],
    ["preorder physical", { product_kind: "physical", preorder: true }, 1000, false],
    ["mixed physical and digital", null, 1000, false],
  ] as const)("calculates preview shipping for %s from actual selected rows", async (_label, input, expectedShipping, expectedAllDigital) => {
    const products = input === null
      ? [product({ product_kind: "digital_download" }), product({ id: "product-b", product_kind: "physical" })]
      : [product(input)];
    const result = await preview(products);
    expect(result.shipping).toBe(expectedShipping);
    expect(result.all_digital).toBe(expectedAllDigital);
  });

  it("fails closed to shipping when the selected product is absent", async () => {
    const result = await preview([null]);
    expect(result.shipping).toBe(1000);
    expect(result.all_digital).toBe(false);
  });

  it("refuses a physical-cart shipping preview when the MY rate is absent", async () => {
    await expect(preview([product({ product_kind: "physical" })], { shippingRates: [] }))
      .rejects.toThrow("CART_SHIPPING_UNAVAILABLE");
    await expect(preview([product({ product_kind: "physical" })], { shippingRates: null }))
      .rejects.toThrow("CART_SHIPPING_UNAVAILABLE");
    await expect(preview([product({ product_kind: "physical" })], { shippingReadError: "network down" }))
      .rejects.toThrow("CART_SHIPPING_UNAVAILABLE");
  });

  it.each([
    [{ region: "MY", rate_cents: 0, free_above_cents: null, currency: "USD" }],
    [{ region: "MY", rate_cents: -1, free_above_cents: null, currency: "MYR" }],
    [{ region: "MY", rate_cents: 1000, free_above_cents: -1, currency: "MYR" }],
  ])("refuses corrupt physical shipping rate rather than previewing RM0", async (rate) => {
    await expect(preview([product({ product_kind: "physical" })], { shippingRates: [rate] }))
      .rejects.toThrow("CART_SHIPPING_UNAVAILABLE");
  });

  it("still provides a zero-shipping digital preview without a configured rate", async () => {
    const result = await preview([product({ product_kind: "digital_download" })], { shippingRates: [] });
    expect(result.shipping).toBe(0);
    expect(result.all_digital).toBe(true);
  });

  it("refuses a failed or missing bundle read instead of showing an undiscounted total", async () => {
    const item = product({ product_kind: "physical" });
    await expect(preview([item], { bundleReadError: "RLS denied" }))
      .rejects.toThrow("CART_BUNDLE_UNAVAILABLE");
    await expect(preview([item], { bundleRows: null }))
      .rejects.toThrow("CART_BUNDLE_UNAVAILABLE");
  });

  it("uses valid scoped bundle percentages and ignores invalid offers like the quote resolver", async () => {
    const goods = [product({ product_kind: "physical" }),
      product({ id: "product-b", product_kind: "physical" })];
    const valid = await preview(goods, {
      bundleRows: [{ id: "bundle-a", product_ids: ["product-a", "product-b"], discount_pct: 10 }],
    });
    expect(valid.bundle_discount).toBe(200);
    const malformed = await preview(goods, {
      bundleRows: [{ id: "bundle-a", product_ids: ["product-a", "product-b"], discount_pct: 12.345 }],
    });
    expect(malformed.bundle_discount).toBe(0);
    expect(malformed.bundle_id).toBe(null);
  });

  it("matches authoritative bundle-then-welcome quote money without overpromising discounts", async () => {
    const goods = [product({ product_kind: "physical" }),
      product({ id: "product-b", product_kind: "physical" })];
    const bundleRows = [{ id: "bundle-a", product_ids: ["product-a", "product-b"], discount_pct: 10 }];
    const cart = await preview(goods, { bundleRows, paidCount: 0, welcomeClaim: null });
    const quote = calculateCommerceQuote({
      lines: [
        { product_id: "product-a", variant_id: "variant-a", product_kind: "physical", quantity: 1,
          currency: "MYR", preorder: false, unit_price_cents: 1000 },
        { product_id: "product-b", variant_id: "variant-b", product_kind: "physical", quantity: 1,
          currency: "MYR", preorder: false, unit_price_cents: 1000 },
      ],
      membership: { tier: "free", welcome_eligible: true },
      product_rules: [],
      bundle_rules: [{ id: "bundle-a", product_ids: ["product-a", "product-b"], percent: 10 }],
      shipping: { region: "MY", rate_cents: 1000, free_above_cents: null, currency: "MYR" },
      tax_cents: 0,
    });
    expect(cart.bundle_discount).toBe(quote.product_discounts[0].amount_cents);
    expect(cart.signup_discount).toBe(quote.order_discounts[0].amount_cents);
    expect(cart.total).toBe(quote.grand_total_cents);
  });

  it("refuses a failed paid-history count instead of inventing a first-purchase 10%", async () => {
    const item = product({ product_kind: "physical" });
    await expect(preview([item], { paidReadError: "temporary failure", paidCount: null }))
      .rejects.toThrow("CART_WELCOME_ELIGIBILITY_UNAVAILABLE");
    await expect(preview([item], { paidCount: null }))
      .rejects.toThrow("CART_WELCOME_ELIGIBILITY_UNAVAILABLE");
  });

  it("checks the existing welcome claim before promising first-purchase savings", async () => {
    const item = product({ product_kind: "physical" });
    const first = await preview([item], { paidCount: 0, welcomeClaim: null });
    expect(first.signup_pct).toBe(10);
    expect(first.signup_discount).toBe(100);
    const claimed = await preview([item], { paidCount: 0, welcomeClaim: { order_id: "order-existing" } });
    expect(claimed.signup_pct).toBe(0);
    expect(claimed.signup_discount).toBe(0);
    await expect(preview([item], { paidCount: 0, welcomeReadError: "RLS denied" }))
      .rejects.toThrow("CART_WELCOME_ELIGIBILITY_UNAVAILABLE");
  });

  it("NEGATIVE CONTROL: omitting a projected atom is detected, then the harness source is restored byte-identically", async () => {
    const validOverride = product({
      product_kind: "physical",
      fulfillment_type: "physical",
      inventory_policy: "finite",
      delivery_method: "none",
      billing_model: "one_time",
      payment_policy: "external_provider",
    });
    const baseline = await preview([validOverride]);
    expect(baseline.shipping).toBe(0);
    const original = readFileSync(join(process.cwd(), "src/test/cart-digital-preview-no-shipping.test.ts"));
    const originalHash = createHash("sha256").update(original).digest("hex");
    try {
      cartHarness.omitProductField = "delivery_method";
      const negative = await preview([validOverride]);
      expect(negative.shipping).toBe(1000);
      expect(negative.all_digital).toBe(false);
    } finally {
      cartHarness.omitProductField = null;
      const restored = readFileSync(join(process.cwd(), "src/test/cart-digital-preview-no-shipping.test.ts"));
      expect(createHash("sha256").update(restored).digest("hex")).toBe(originalHash);
    }
    const restored = await preview([validOverride]);
    expect(restored.shipping).toBe(0);
  });
});

it("R110 reads shipping and bundle configuration concurrently with owned cart lines",async()=>{
 let release!:()=>void;
 cartHarness.holdItems=new Promise<void>(resolve=>{release=resolve;});
 const pending=preview([product({product_kind:"physical"})]);
 try{
   await vi.waitFor(()=>expect(cartHarness.adminQueries.some(q=>q.table==="shipping_rates")).toBe(true),{timeout:500});
   expect(cartHarness.adminQueries.some(q=>q.table==="product_bundles")).toBe(true);
 }finally{release();await pending;cartHarness.holdItems=null;}
 expect((await pending).shipping).toBe(1000);
});
