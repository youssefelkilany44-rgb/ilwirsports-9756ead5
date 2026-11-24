/**
 * Spec 015 T014 (FR-A06) — the package requirement is product configuration
 * (`products.requires_package`), never a slug check.
 *
 * Negative controls that would fail on the old slug-coupled code:
 *  − a cloned product with `requires_package=false` prices without a package,
 *  − a product with `requires_package=true` and no package still returns
 *    `QUOTE_PACKAGE_UNAVAILABLE`,
 *  − the "Kit printing is temporarily unavailable" branch is driven by the
 *    published input config being disabled, on ANY product.
 */
import { beforeEach, expect, it, vi } from "vitest";
import { resolveCommerceQuote } from "@/lib/commerce-quote.server";
import { OBSIDIAN_INPUT_PRESET } from "@/lib/product-personalization";

const membership = vi.hoisted(() => vi.fn());
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: membership }));
beforeEach(() => membership.mockResolvedValue({ ok: true, tier: "pro" }));

function client(overrides: Record<string, any> = {}) {
  const results: Record<string, any> = {
    product_variants: { data: [], error: null },
    commerce_welcome_blocking_orders_v1: { count: 1, error: null },
    commerce_welcome_claims: { data: null, error: null },
    store_volume_tiers: { data: [], error: null },
    product_bundles: { data: [], error: null },
    store_gwp_offers: { data: null, error: null },
    shipping_rates: {
      data: { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" },
      error: null,
    },
    ...overrides,
  };
  const from = vi.fn((table: string) => {
    if (!(table in results)) throw new Error(`Unexpected table ${table}`);
    const query: any = { then: (resolve: any) => Promise.resolve(results[table]).then(resolve) };
    for (const method of ["select", "in", "eq", "order", "limit", "maybeSingle"]) query[method] = () => query;
    return query;
  });
  return { from, rpc: vi.fn().mockImplementation(async (name: string) => { if(name==="commerce_free_reward_quote_v1") return {data:{status:"none",amount_cents:0},error:null}; throw new Error("Unexpected RPC "+name); }) };
}

function variantProduct(extra: Record<string, any> = {}): { data: Array<Record<string, any>>; error: null } {
  return {
    data: [{
      id: "v1", price_cents: 7900, stock: 10, reserved: 0, package_id: null,
      products: {
        id: "p1", slug: "cloned-product", currency: "MYR", product_kind: "physical",
        preorder: false, is_active: true, status: "published", catalog_visible: true,
        ...extra,
      },
    }],
    error: null,
  };
}

const request = { items: [{ variant_id: "v1", quantity: 1 }], shipping_country: "MY" };

it("prices a cloned product with requires_package=false without a package", async () => {
  const quote = await resolveCommerceQuote(
    client({ product_variants: variantProduct({ requires_package: false }) }),
    request,
    null,
  );
  expect(quote.lines).toHaveLength(1);
  expect(quote.grand_total_cents).toBeGreaterThan(0);
});

it("still returns QUOTE_PACKAGE_UNAVAILABLE for requires_package=true with no package", async () => {
  await expect(
    resolveCommerceQuote(
      client({ product_variants: variantProduct({ requires_package: true }) }),
      request,
      null,
    ),
  ).rejects.toThrow("QUOTE_PACKAGE_UNAVAILABLE");
});

it("prices a requires_package=true line once a package is present", async () => {
  const row = variantProduct({ requires_package: true });
  row.data[0].package_id = "package-1";
  const quote = await resolveCommerceQuote(client({ product_variants: row }), request, null);
  expect(quote.lines).toHaveLength(1);
});

it("refuses a disabled published input config on any product, not just the jersey slug", async () => {
  const revision = "33333333-3333-3333-3333-333333333333";
  await expect(
    resolveCommerceQuote(
      client({
        product_variants: variantProduct({
          requires_package: false,
          customer_input_schema: { ...OBSIDIAN_INPUT_PRESET, revision, enabled: false },
        }),
      }),
      request,
      null,
    ),
  ).rejects.toThrow("Kit printing is temporarily unavailable");
});

it("prices a product with no package requirement and no input config (slug is irrelevant)", async () => {
  // Same row shape the old code gated on `slug === "ilwir-obsidian-energy"`,
  // but with a different slug and no `requires_package` — it must price.
  const quote = await resolveCommerceQuote(
    client({ product_variants: variantProduct({ slug: "another-jersey", requires_package: false }) }),
    request,
    null,
  );
  expect(quote.lines[0]?.variant_id).toBe("v1");
});
