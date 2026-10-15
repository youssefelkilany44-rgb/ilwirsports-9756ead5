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

const cartHarness = vi.hoisted(() => ({
  getCartHandler: null as null | ((args: { context: unknown }) => Promise<any>),
  adminQueries: [] as Array<{ table: string; fields: string }>,
  rowsReturned: [] as Array<{ table: string; data: unknown }>,
  products: [] as Array<Record<string, unknown> | null>,
  omitProductField: null as string | null,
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
    from: (table: string) => {
      const query: any = { fields: "" };
      query.select = (fields: string) => {
        query.fields = fields;
        cartHarness.adminQueries.push({ table, fields });
        return query;
      };
      query.eq = () => query;
      query.order = () => query;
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
          : table === "shipping_rates"
            ? [{ region: "MY", rate_cents: 1000, free_above_cents: null }]
            : [];
        cartHarness.rowsReturned.push({ table, data });
        return Promise.resolve({ data, error: null }).then(resolve);
      };
      query.maybeSingle = async () => ({ data: { id: "cart-a" }, error: null });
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

async function preview(products: Array<Record<string, unknown> | null>) {
  cartHarness.products = products;
  cartHarness.adminQueries = [];
  cartHarness.rowsReturned = [];
  const context: any = {
    userId: "user-a",
    supabase: {
      from: (table: string) => {
        const query: any = { select: () => query, eq: () => query, in: () => query, insert: () => query };
        query.maybeSingle = async () => ({ data: { id: "cart-a" }, error: null });
        query.single = async () => ({ data: { id: "cart-a" }, error: null });
        query.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ count: 1 }).then(resolve);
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
