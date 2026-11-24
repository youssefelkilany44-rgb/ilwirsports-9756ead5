import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import type { ToolContext } from "@lovable.dev/mcp-js";
import updateLive from "@/lib/mcp/tools/store-update-live-product";

// m10/M2: the confirm signer refuses without a service key, so the test supplies one.
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-service-role-key";

/** m10: a live price change needs a reason and the confirm_token from its preview. */
async function confirmedPriceEdit(input: any, ctx: unknown) {
  const reason = "Owner approved the test price change";
  const preview: any = await (updateLive as any).handler({ ...input, reason }, ctx);
  // Some test doubles of jsonResult do not nest the payload under its key; accept both shapes.
  if (preview?.isError) throw new Error("price preview failed: " + JSON.stringify(preview));
  const payload = preview?.structuredContent?.live_product_edit ?? preview?.structuredContent;
  if (!payload?.confirmation_required) return preview;
  const confirmed: any = await (updateLive as any).handler({ ...input, reason, confirm_token: payload.confirm_token }, ctx);
  if (confirmed?.isError) throw new Error("price confirm failed: " + JSON.stringify(confirmed));
  return confirmed;
}

import { resolveCommerceQuote } from "@/lib/commerce-quote.server";
import { buildProductJsonLd } from "@/lib/store/product-jsonld";
import { Route as GoogleRoute } from "@/routes/api.public.store-feed.google[.]xml";
import { storefrontProductKey, useStorefrontProduct } from "@/components/store/useStorefrontData";

const h = vi.hoisted(() => ({
  product: {} as Record<string, any>,
  actorId: "staff-1",
  usedNonces: new Set<string>(),
  publicFrom: vi.fn(),
  updateProductDraft: vi.fn(),
  getProduct: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: h.actorId })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  jsonResult: (value: unknown) => ({ structuredContent: value }),
  supabaseServiceRole: () => ({
    from: (table: string) => {
      // m10: the live price change writes its reason row to the audit log.
      if (table === "store_audit_log") return { insert: async () => ({ error: null }) };
      // M3: the price-change token is spent once in mcp_confirm_token_uses (service role).
      if (table === "mcp_confirm_token_uses") {
        return {
          insert: async (row: { nonce: string }) => {
            if (h.usedNonces.has(row.nonce)) return { error: { code: "23505", message: "duplicate key" } };
            h.usedNonces.add(row.nonce);
            return { error: null };
          },
        };
      }
      const query: any = {
        select: () => query,
        eq: () => query,
        in: () => query,
        maybeSingle: async () => ({ data: table === "products" ? h.product : null, error: null }),
      };
      return query;
    },
  }),
}));

vi.mock("@/lib/store/product-authority.server", () => ({
  updateProductDraft: h.updateProductDraft,
  StaffAccessError: class StaffAccessError extends Error {},
}));

vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => ({ from: h.publicFrom }),
}));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store.functions", () => ({ getProduct: h.getProduct, listProducts: vi.fn() }));
vi.mock("@/lib/store-preview.functions", () => ({ getPreviewProduct: vi.fn(), getPreviewStorefront: vi.fn() }));
vi.mock("@/lib/store-public.functions", () => ({ getLiveStorefrontContent: vi.fn() }));
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: vi.fn() }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: vi.fn() }));
vi.mock("@/lib/routes", () => ({ brandedUrl: (path: string) => `https://ilwirsports.app${path}` }));

const PRODUCT = "00000000-0000-4000-8000-000000000010";
const VARIANT = "00000000-0000-4000-8000-000000000020";
const SLUG = "ilwir-match-jersey";
const IMAGE = "https://cdn.ilwirsports.app/jersey.webp";
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

function product(kind = "physical") {
  return {
    id: PRODUCT,
    slug: SLUG,
    title: "ILWIR Match Jersey",
    description: "A verified product description long enough for public catalog truth.",
    price_cents: 12900,
    compare_at_price_cents: null,
    currency: "MYR",
    product_kind: kind,
    billing_model: "one_time",
    fulfillment_type: "physical",
    inventory_policy: "finite",
    delivery_method: "shipping",
    payment_policy: "external_provider",
    external_url: kind === "external_link" ? "https://partner.example/product" : null,
    requires_package: false,
    free_claim_limit: null,
    download_limit: null,
    is_active: true,
    status: "published",
    catalog_visible: true,
    preorder: false,
    metadata: {},
    created_at: "2026-10-01T00:00:00.000Z",
    updated_at: "2026-10-01T00:00:00.000Z",
    product_images: [{ id: "image-1", product_id: PRODUCT, url: IMAGE, alt: "ILWIR match jersey", position: 0 }],
    product_variants: [{
      id: VARIANT,
      product_id: PRODUCT,
      package_id: null,
      size: "M",
      color: "black",
      stock: 10,
      reserved: 0,
      available: 10,
      price_cents: null,
      sku: "ILWIR-M",
      gtin: null,
      mpn: null,
      sort: 0,
    }],
  };
}

function publicQuery(table: string) {
  const query: any = {
    select: () => query,
    eq: () => query,
    order: () => query,
    limit: async () => ({ data: [h.product], error: null }),
    in: async () => {
      if (table === "store_public_product_images") return { data: h.product.product_images, error: null };
      if (table === "store_public_product_variants") return { data: h.product.product_variants, error: null };
      if (table === "store_public_product_packages") return { data: [], error: null };
      throw new Error(`Unexpected public catalogue table: ${table}`);
    },
  };
  return query;
}

function quoteClient() {
  const results: Record<string, any> = {
    product_variants: {
      data: [{
        id: VARIANT,
        product_id: PRODUCT,
        price_cents: null,
        stock: 10,
        reserved: 0,
        products: {
          id: PRODUCT,
          slug: SLUG,
          price_cents: h.product.price_cents,
          currency: h.product.currency,
          product_kind: h.product.product_kind,
          preorder: false,
          is_active: true,
          status: "published",
          catalog_visible: true,
        },
      }],
      error: null,
    },
    commerce_welcome_blocking_orders_v1: { count: 0, error: null },
    commerce_welcome_claims: { data: null, error: null },
    store_volume_tiers: { data: [], error: null },
    product_bundles: { data: [], error: null },
    store_gwp_offers: { data: null, error: null },
    shipping_rates: { data: { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" }, error: null },
  };
  return {
    from: (table: string) => {
      const query: any = { select: () => query, eq: () => query, in: () => query, order: () => query, limit: () => query };
      query.maybeSingle = async () => results[table];
      query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(results[table]).then(resolve, reject);
      return query;
    },
    rpc: vi.fn().mockImplementation(async (name: string) => { if(name==="commerce_free_reward_quote_v1") return {data:{status:"none",amount_cents:0},error:null}; throw new Error("Unexpected RPC "+name); }),
  };
}

async function editPrice() {
  const result = await confirmedPriceEdit(
    { product_id: PRODUCT, patch: { price_cents: 14900 }, dry_run: false, trace_id: "qa-price-edit" } as never,
    ctx,
  );
  expect((result as any).isError).toBeUndefined();
  expect(h.product.price_cents).toBe(14900);
}

function PdpPrice() {
  const query = useStorefrontProduct("live", SLUG);
  return React.createElement("output", { "data-testid": "pdp-price" }, String(query.data?.product.price_cents ?? "loading"));
}

beforeEach(() => {
  h.product = product();
  h.actorId = "staff-1";
  h.usedNonces = new Set();
  h.publicFrom.mockImplementation((table: string) => publicQuery(table));
  h.updateProductDraft.mockReset().mockImplementation(async (input: Record<string, unknown>) => {
    h.product = { ...h.product, ...input };
    return h.product;
  });
  h.getProduct.mockReset().mockImplementation(async () => ({ product: h.product, reviews: [], related: [] }));
});

afterEach(() => cleanup());

describe("022 T161 next-read price propagation", () => {
  it("changes the actual Google feed response and content ETag after a price edit", async () => {
    const url = "https://ilwirsports.app/api/public/store-feed/google.xml";
    const before = await (GoogleRoute.options.server!.handlers as any).GET({ request: new Request(url) });
    const beforeEtag = before.headers.get("etag");
    const beforeBody = await before.text();
    expect(beforeBody).toContain("<g:price>129.00 MYR</g:price>");

    await editPrice();

    const after = await (GoogleRoute.options.server!.handlers as any).GET({ request: new Request(url) });
    const afterBody = await after.text();
    expect(after.status).toBe(200);
    expect(afterBody).toContain("<g:price>149.00 MYR</g:price>");
    expect(after.headers.get("etag")).not.toBe(beforeEtag);
    expect(after.headers.get("cache-control")).not.toMatch(/(?:max-age|s-maxage)=([1-9]\d*)/i);

    const jsonLd = buildProductJsonLd({
      slug: SLUG,
      title: h.product.title,
      description: h.product.description,
      currency: h.product.currency,
      priceCents: h.product.price_cents,
      minPriceCents: h.product.price_cents,
      maxPriceCents: h.product.price_cents,
      offerCount: 1,
      totalStock: 10,
      productKind: h.product.product_kind,
      billingModel: h.product.billing_model,
      externalUrl: h.product.external_url,
      imageUrl: IMAGE,
    }, { url: `https://ilwirsports.app/product/${SLUG}` });
    const offers = (jsonLd[0] as any).offers;
    expect(offers.lowPrice ?? offers.price).toBe("149.00");
  });

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "refetches a cached %s PDP price when it is mounted after the edit",
    async (kind) => {
      h.product = product(kind);
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      queryClient.setQueryData(storefrontProductKey("live", SLUG), {
        product: {
          ...h.product,
          price_cents: 12900,
        },
        reviews: [],
        related: [],
      });
      await editPrice();

      const view = render(
        React.createElement(QueryClientProvider, { client: queryClient }, React.createElement(PdpPrice)),
      );
      await waitFor(() => expect(view.getByTestId("pdp-price").textContent).toBe("14900"));
      expect(h.getProduct).toHaveBeenCalledWith({ data: { slug: SLUG } });
      queryClient.clear();
    },
  );

  it("prices the cart quote from the edited product row on its next resolution", async () => {
    await editPrice();
    const quote = await resolveCommerceQuote(
      quoteClient() as never,
      { items: [{ variant_id: VARIANT, quantity: 1 }], shipping_country: "MY" },
      null,
    );
    expect(quote.lines[0].unit_price_cents).toBe(14900);
  });

  it("refuses a price-change token minted for another staff member, then refuses its replay", async () => {
    const input = { product_id: PRODUCT, patch: { price_cents: 14900 }, dry_run: false, reason: "Owner approved the test price change" };
    const preview: any = await (updateLive as any).handler(input, ctx);
    const token = (preview.structuredContent.live_product_edit ?? preview.structuredContent).confirm_token;
    expect(typeof token).toBe("string");

    h.actorId = "staff-2";
    const otherActor: any = await (updateLive as any).handler({ ...input, confirm_token: token }, ctx);
    expect(otherActor.isError).toBe(true);
    expect(otherActor.structuredContent.error.code).toBe("confirm_token_invalid");
    expect(h.product.price_cents).toBe(12900);

    h.actorId = "staff-1";
    const first: any = await (updateLive as any).handler({ ...input, confirm_token: token }, ctx);
    expect(first.isError).toBeFalsy();
    expect(h.product.price_cents).toBe(14900);

    // Put the previewed state back so the same fingerprint is checked again; only the spent nonce refuses it.
    h.product = { ...h.product, price_cents: 12900 };
    const replay: any = await (updateLive as any).handler({ ...input, confirm_token: token }, ctx);
    expect(replay.isError).toBe(true);
    expect(replay.structuredContent.error.code).toBe("confirm_token_used");
    expect(h.product.price_cents).toBe(12900);
  });
});
