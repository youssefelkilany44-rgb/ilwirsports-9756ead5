import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import {
  productDetailErrorSchema,
  productDetailSchema,
} from "@/lib/mcp/product-detail-contracts.server";
import {
  createDetailBoundary,
  DETAIL_PRIVATE,
} from "@/test/support/merchant-product-detail-boundary";
import createDraft from "@/lib/mcp/tools/store-create-product-draft";
import updateLive from "@/lib/mcp/tools/store-update-live-product";

/** m10: a live price change needs a reason and the confirm_token from its preview. */
async function confirmedPriceEdit(input: any, ctx: unknown) {
  const reason = "Owner approved the test price change";
  const preview: any = await (updateLive as any).handler({ ...input, reason }, ctx);
  // Some test doubles of jsonResult do not nest the payload under its key; accept both shapes.
  const payload = preview?.structuredContent?.live_product_edit ?? preview?.structuredContent;
  if (!payload?.confirmation_required) return preview;
  return (updateLive as any).handler({ ...input, reason, confirm_token: payload.confirm_token }, ctx);
}

import publishWithConfirmation from "@/lib/mcp/tools/store-publish-product-with-confirmation";
import managePackages from "@/lib/mcp/tools/store-manage-product-packages";
import attachDigitalAsset from "@/lib/mcp/tools/store-attach-digital-asset";
import manageMedia from "@/lib/mcp/tools/store-manage-product-media";
import setVariants from "@/lib/mcp/tools/store-set-variants";
import setProductActive from "@/lib/mcp/tools/store-set-product-active";
import deleteProduct from "@/lib/mcp/tools/store-delete-product";
import adminListProducts from "@/lib/mcp/tools/admin-list-products";
import adminGetProductDetail from "@/lib/mcp/tools/admin-get-product-detail";
import { loadFeedItems } from "@/lib/store-feed.server";
import { buildProductJsonLd } from "@/lib/store/product-jsonld";
import { resolveCommerceQuote } from "@/lib/commerce-quote.server";

const h = vi.hoisted(() => ({
  product: {} as Record<string, any>,
  detailBoundary: null as ReturnType<typeof createDetailBoundary> | null,
  articles: [] as Array<Record<string, any>>,
  articlePlans: [] as Array<Record<string, any>>,
  publicQueries: [] as Array<Record<string, unknown>>,
  auditRows: [] as Array<Record<string, unknown>>,
  updateProductDraft: vi.fn(),
  createProductDraft: vi.fn(),
  publishProduct: vi.fn(),
  publishInput: undefined as unknown,
  confirmVariantPackages: vi.fn(),
  attachDigitalAsset: vi.fn(),
  previewMutation: vi.fn(),
  confirmMutation: vi.fn(),
  previewProductImages: vi.fn(),
  confirmProductImages: vi.fn(),
  previewVariants: vi.fn(),
  confirmVariants: vi.fn(),
  previewVisibilityChange: vi.fn(),
  confirmVisibilityChange: vi.fn(),
  previewDelete: vi.fn(),
  confirmDelete: vi.fn(),
  adminAudit: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => {
  const rows = (table: string) =>
    table === "products" ? [h.product] : table === "product_images" ? (h.product.product_images ?? []) : [];
  const query = (table: string) => {
    const q: any = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({ data: rows(table)[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve({ data: rows(table), error: null }).then(resolve, reject),
      insert: async (row: Record<string, unknown>) => {
        if (table === "store_audit_log") h.auditRows.push({ source: "tool-insert", ...row });
        return { error: null };
      },
    };
    return q;
  };
  return {
    errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
    jsonResult: (value: unknown) => ({ structuredContent: value }),
    supabaseForUser: () => ({}),
    supabaseServiceRole: () => ({
      from: (table: string) => {
        if (!h.detailBoundary) return query(table);
        if (
          table === "products" ||
          table === "product_variants" ||
          table === "product_images" ||
          table === "product_digital_assets"
        ) {
          return h.detailBoundary.client.from(table);
        }
        throw new Error("Unexpected table in the isolated detail fixture");
      },
      storage: {
        from: () => ({
          list: async () => ({ data: [{ name: "lesson.pdf", metadata: { size: 1024, mimetype: "application/pdf" } }], error: null }),
          createSignedUrl: async () => ({ data: { signedUrl: "https://storage.example.test/signed" }, error: null }),
        }),
      },
    }),
  };
});

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({
  logAdminMutation: vi.fn(async (_sb: unknown, _actor: string, action: string) => {
    h.adminAudit(action);
    h.auditRows.push({ source: "tool-helper", action });
  }),
}));

vi.mock("@/lib/store/product-authority.server", () => ({
  createProductDraft: h.createProductDraft,
  updateProductDraft: h.updateProductDraft,
  publishProduct: h.publishProduct,
  confirmVariantPackages: h.confirmVariantPackages,
  previewVariantPackages: vi.fn(),
  attachDigitalAsset: h.attachDigitalAsset,
  previewMutation: h.previewMutation,
  confirmMutation: h.confirmMutation,
  previewProductImages: h.previewProductImages,
  confirmProductImages: h.confirmProductImages,
  previewVariants: h.previewVariants,
  confirmVariants: h.confirmVariants,
  previewVisibilityChange: h.previewVisibilityChange,
  confirmVisibilityChange: h.confirmVisibilityChange,
  previewDelete: h.previewDelete,
  confirmDelete: h.confirmDelete,
  StaffAccessError: class StaffAccessError extends Error {},
  PublishNotReadyError: class PublishNotReadyError extends Error {
    reasons: string[] = [];
  },
}));

vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: vi.fn(() => "stable-fingerprint"),
  issueConfirmToken: vi.fn(() => "confirmed-token-1"),
  verifyConfirmToken: vi.fn(() => ({ ok: true })),
  redeemConfirmTokens: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: vi.fn(() => ({
    from: (table: string) => {
      const query: any = {
        select: (columns?: string) => (h.publicQueries.push({ table, op: "select", columns }), query),
        eq: (column: string, value: unknown) => (h.publicQueries.push({ table, op: "eq", column, value }), query),
        ilike: (column: string, value: unknown) => (h.publicQueries.push({ table, op: "ilike", column, value }), query),
        not: (column: string, operator: string, value: unknown) =>
          (h.publicQueries.push({ table, op: "not", column, operator, value }), query),
        order: (column: string) => (h.publicQueries.push({ table, op: "order", column }), query),
        limit: () => query,
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve({
            data:
              table === "store_public_products" && h.product.is_active && h.product.status === "published" &&
              h.product.catalog_visible && !h.product.archived_at
                ? [h.product]
                : [],
            error: null,
          }).then(resolve, reject),
      };
      return query;
    },
  })),
}));
vi.mock("@/lib/store-public-catalogue.server", () => ({
  PUBLIC_PRODUCTS_VIEW: "store_public_products",
  isPublicCatalogueEligible: (row: { slug?: string | null } | null | undefined) =>
    Boolean(row?.slug) && !["qa-free-dua-card", "qa-ramadan-training-plan"].includes(String(row?.slug).toLowerCase()),
  readPublicProductRows: vi.fn(async (build?: (columns: string) => unknown) => {
    build?.("id, title, price_cents");
    return h.product.is_active && h.product.status === "published" && h.product.catalog_visible && !h.product.archived_at
      ? [h.product]
      : [];
  }),
  hydratePublicProductChildren: vi.fn(async (_client: unknown, rows: unknown[]) => rows),
}));
vi.mock("@/lib/store-badges.server", () => ({
  computeBestSellerIds: vi.fn(async () => []),
  sumStock: (variants: Array<{ stock?: number }>) => variants.reduce((total, row) => total + (row.stock ?? 0), 0),
}));
vi.mock("@/lib/store-badges", () => ({ deriveBadges: vi.fn(() => []) }));
vi.mock("@/lib/brand-image-asset.server", () => ({
  brandImageAssetForStore: vi.fn(async (imageUrl: string) => ({ plainUrl: imageUrl })),
}));
vi.mock("@/lib/membership.functions", () => ({
  resolveActiveMembershipTier: vi.fn(async () => ({ ok: true, tier: "free" })),
}));
vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => {
    const builder: any = new Proxy({}, { get: () => () => builder });
    return builder;
  },
  createServerFn: () => {
    const builder: any = {
      inputValidator: () => builder,
      middleware: () => builder,
      handler: (handler: (opts: any) => unknown) => Object.assign(async () => undefined, { __handler: handler }),
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: () => null,
  notFound: () => Object.assign(new Error("not found"), { isNotFound: true }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let operation: "select" | "insert" | "update" = "select";
      let payload: any;
      const filters: Array<[string, string, unknown]> = [];
      const rows = () => table === "products" ? [h.product] : table === "articles" ? h.articles : [];
      const read = (row: Record<string, any>, column: string) =>
        column === "metadata->>launched_at" ? row.metadata?.launched_at : row[column];
      const matches = (row: Record<string, any>) =>
        filters.every(([op, column, value]) => {
          const actual = read(row, column);
          if (op === "eq") return actual === value;
          if (op === "neq") return actual !== value;
          if (op === "is") return actual === value;
          if (op === "in") return Array.isArray(value) && value.includes(actual);
          if (op === "lte") return String(actual ?? "") <= String(value);
          if (op === "or") return orMatches(row, String(value));
          return true;
        });
      // PostgREST `or=(a.op.v,b.op.v)`: any clause matches. `metadata->>key` is
      // text in Postgres, so JSON true compares as "true" and missing as null.
      const orMatches = (row: Record<string, any>, expr: string) =>
        expr.split(",").some((clause) => {
          const [column, op, ...rest] = clause.split(".");
          const expected = rest.join(".");
          const raw = column.startsWith("metadata->>")
            ? row.metadata?.[column.slice("metadata->>".length)]
            : row[column];
          const text = raw == null ? null : String(raw);
          if (op === "is") return expected === "null" ? text === null : text === expected;
          if (op === "eq") return text === expected;
          throw new Error(`fake supabase: unsupported or-clause ${clause}`);
        });
      const query: any = {
        select: () => query,
        eq: (column: string, value: unknown) => (filters.push(["eq", column, value]), query),
        neq: (column: string, value: unknown) => (filters.push(["neq", column, value]), query),
        is: (column: string, value: unknown) => (filters.push(["is", column, value]), query),
        in: (column: string, value: unknown) => (filters.push(["in", column, value]), query),
        lte: (column: string, value: unknown) => (filters.push(["lte", column, value]), query),
        or: (expr: string) => (filters.push(["or", "", expr]), query),
        order: () => query,
        limit: () => query,
        update: (value: unknown) => (operation = "update", payload = value, query),
        insert: (value: unknown) => (operation = "insert", payload = value, query),
        upsert: async (value: unknown) => {
          if (table === "article_agent_memory") h.articlePlans.push(value as Record<string, any>);
          return { error: null };
        },
        maybeSingle: async () => ({ data: execute()[0] ?? null, error: null }),
        single: async () => ({ data: execute()[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve({ data: execute(), error: null }).then(resolve, reject),
      };
      function execute() {
        if (operation === "insert") {
          const inserted = { id: "inserted-" + (rows().length + 1), updated_at: new Date().toISOString(), ...payload };
          if (table === "articles") h.articles.push(inserted);
          if (table === "store_audit_log") h.auditRows.push(inserted);
          return [inserted];
        }
        const matched = rows().filter(matches);
        if (operation === "update") {
          for (const row of matched) Object.assign(row, payload);
        }
        return matched;
      }
      return query;
    },
  },
}));

const PRODUCT = "00000000-0000-4000-8000-000000000010";
const VARIANT = "00000000-0000-4000-8000-000000000011";
const IMAGE = "https://cdn.ilwirsports.app/jersey.webp";
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

function quoteClient(variantPriceCents: number | null = null, variantId = VARIANT) {
  const rows: Record<string, any> = {
    product_variants: {
      data: [{
        id: variantId,
        price_cents: variantPriceCents,
        stock: 4,
        reserved: 0,
        package_id: null,
        products: {
          ...h.product,
          archived_at: null,
          draft_of: null,
          early_access_until: null,
          customer_input_schema: null,
          requires_package: false,
        },
      }],
      error: null,
    },
    commerce_welcome_blocking_orders_v1: { count: 1, error: null },
    commerce_welcome_claims: { data: null, error: null },
    store_volume_tiers: { data: [], error: null },
    product_bundles: { data: [], error: null },
    store_gwp_offers: { data: null, error: null },
    shipping_rates: { data: { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" }, error: null },
  };
  return {
    rpc: async () => ({ data: null, error: null }),
    from: (table: string) => {
      const query: any = {
        select: () => query,
        eq: () => query,
        in: () => query,
        order: () => query,
        limit: () => query,
        maybeSingle: async () => rows[table],
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(rows[table]).then(resolve, reject),
      };
      return query;
    },
  };
}

function product(kind: string, overrides: Record<string, unknown> = {}) {
  return {
    id: PRODUCT,
    title: "ILWIR Match Jersey",
    slug: "ilwir-match-jersey",
    description: "A verified product description long enough for public catalog truth.",
    price_cents: 12900,
    currency: "MYR",
    product_kind: kind,
    billing_model: "one_time",
    external_url: kind === "external_link" ? "https://partner.example/product" : null,
    is_active: true,
    status: "published",
    catalog_visible: true,
    updated_at: "2026-10-22T00:00:00.000Z",
    preorder: false,
    inventory_policy: kind === "physical" ? "finite" : "none",
    fulfillment_type: kind === "physical" ? "physical" : kind === "digital_download" ? "digital" : kind === "external_link" ? "none" : "entitlement",
    delivery_method: kind === "physical" ? "shipping" : kind === "digital_download" ? "download" : kind === "external_link" ? "none" : "account_unlock",
    payment_policy: kind === "external_link" ? "none" : "external_provider",
    metadata: {},
    product_images: [
      { id: "image-1", url: IMAGE, alt: "ILWIR match jersey", position: 0 },
      { id: "image-2", url: "https://cdn.ilwirsports.app/jersey-back.webp", alt: "Jersey back", position: 1 },
    ],
    product_variants: [
      { id: VARIANT, size: "M", color: "black", stock: 4, available: 4, price_cents: null },
    ],
    product_digital_assets: kind === "digital_download" ? [{ storage_path: "digital/lesson.pdf", is_current: true }] : [],
    ...overrides,
  };
}

// Supply explicit raw database rows only for the detail invocation. The legacy
// shared rows and query fake remain unchanged for all other tool assertions.
function countedDetailFixture() {
  const fixture = createDetailBoundary();
  fixture.tables.products = [
    {
      compare_at_price_cents: null,
      requires_package: false,
      archived_at: null,
      created_at: "2026-10-01T00:00:00.000Z",
      faq: null,
      ...h.product,
    },
  ];
  const rows = z.array(z.record(z.unknown()));
  fixture.tables.product_variants = rows.parse(h.product.product_variants).map((row, index) => ({
    product_id: PRODUCT,
    package_id: null,
    sku: null,
    sort: index,
    gtin: null,
    mpn: null,
    ...row,
  }));
  fixture.tables.product_images = rows.parse(h.product.product_images).map((row, index) => ({
    ...row,
    product_id: PRODUCT,
    id: "00000000-0000-4000-8000-" + String(index + 20).padStart(12, "0"),
  }));
  fixture.tables.product_digital_assets = rows
    .parse(h.product.product_digital_assets)
    .map((row, index) => ({
      ...row,
      product_id: PRODUCT,
      id: "00000000-0000-4000-8000-" + String(index + 30).padStart(12, "0"),
    }));
  return fixture;
}

async function readCountedDetail(fixture = countedDetailFixture()) {
  const previous = h.detailBoundary;
  h.detailBoundary = fixture;
  try {
    return await adminGetProductDetail.handler({ product_id: PRODUCT }, ctx);
  } finally {
    h.detailBoundary = previous;
  }
}

const detailOutput = z.object({ detail: productDetailSchema }).strict();
function expectDetailFailure(value: unknown, code: string) {
  const reply = z
    .object({
      isError: z.literal(true),
      structuredContent: z.object({ error: productDetailErrorSchema }).strict(),
    })
    .parse(value);
  expect(reply.structuredContent.error.code).toBe(code);
  expect(JSON.stringify(value)).not.toContain(DETAIL_PRIVATE);
}

beforeEach(() => {
  h.product = product("physical");
  h.detailBoundary = null;
  h.articles = [];
  h.articlePlans = [];
  h.publicQueries = [];
  h.auditRows = [];
  h.adminAudit.mockClear();
  h.updateProductDraft.mockReset().mockImplementation(async (input: Record<string, unknown>) => {
    h.product = { ...h.product, ...input };
    h.auditRows.push({ source: "authority", action: "store.product_draft_update" });
    return h.product;
  });
  h.createProductDraft.mockReset().mockImplementation(async (input: Record<string, unknown>) => {
    h.product = { ...input, id: PRODUCT, product_images: [], product_variants: [] };
    h.auditRows.push({ source: "authority", action: "store.product_draft_create" });
    return h.product;
  });
  h.publishProduct.mockReset().mockImplementation(async (input: Record<string, unknown>) => {
    h.auditRows.push({ source: "authority", action: "store.product_publish" });
    h.product = { ...h.product, is_active: true, status: "published", catalog_visible: true };
    h.publishInput = input;
    return h.product;
  });
  h.confirmVariantPackages.mockReset();
  h.attachDigitalAsset.mockReset().mockImplementation(async () => {
    h.auditRows.push({ source: "authority", action: "store.product_asset_attach" });
    return { version: 2 };
  });
  h.previewMutation.mockReset().mockResolvedValue({ diff: {}, diffHash: "valid-preview-hash-0001" });
  h.confirmMutation.mockReset().mockImplementation(async (input: Record<string, any>) => {
    h.product = { ...h.product, ...input.patch };
    h.auditRows.push({ source: "authority", action: input.tool });
    return { changed: true, audit_id: "mutation-audit-1" };
  });
  h.previewProductImages.mockReset().mockResolvedValue({ diff: {}, diffHash: "valid-media-preview-hash-0001" });
  h.confirmProductImages.mockReset().mockImplementation(async (input: Record<string, any>) => {
    const images = [...h.product.product_images];
    const change = input.change;
    if (input.action === "add") {
      const stored = await input.materialize();
      images.push({ id: "image-added", url: stored.url, alt: change.alt, position: images.length });
    } else if (input.action === "set_alt") {
      const image = images.find((row) => row.id === change.image_id);
      if (image) image.alt = change.alt;
    } else if (input.action === "reorder") {
      images.sort((left, right) => change.order.indexOf(left.id) - change.order.indexOf(right.id));
    } else if (input.action === "make_primary") {
      images.sort((left, right) => Number(right.id === change.image_id) - Number(left.id === change.image_id));
    } else if (input.action === "remove") {
      h.product.product_images = images.filter((row: Record<string, unknown>) => row.id !== change.image_id);
    }
    if (input.action !== "remove") h.product.product_images = images.map((row, position) => ({ ...row, position }));
    h.auditRows.push({ source: "authority", action: "store.product_media_edit" });
    return { changed: 1, audit_id: "media-audit-1" };
  });
  h.previewVariants.mockReset().mockResolvedValue({ diff: {}, diffHash: "valid-variants-preview-hash-0001" });
  h.confirmVariants.mockReset().mockImplementation(async (input: Record<string, any>) => {
    // This matrix models unreserved variants. The public view supplies the derived available column.
    h.product = {
      ...h.product,
      product_variants: input.variants.map((variant: Record<string, unknown>) => ({
        ...variant,
        available: variant.stock,
      })),
    };
    h.auditRows.push({ source: "authority", action: "store.product_variants_replace" });
    return { changed: 1, audit_id: "variants-audit-1" };
  });
  h.previewVisibilityChange.mockReset().mockResolvedValue({ diff: {}, diffHash: "valid-visibility-preview-hash-0001" });
  h.confirmVisibilityChange.mockReset().mockImplementation(async (input: Record<string, any>) => {
    const patch = input.mode === "archive"
      ? { is_active: false, status: "archived", catalog_visible: false, archived_at: "2026-10-23T00:00:00.000Z" }
      : { is_active: false, status: "draft", catalog_visible: false, archived_at: null };
    h.product = { ...h.product, ...patch };
    h.auditRows.push({ source: "authority", action: "store.product_visibility" });
    // Mirror the S authority contract: both unpublish and archive withdraw the auto article.
    if (input.mode === "unpublish" || input.mode === "archive") {
      const { onProductUnpublished } = await import("@/lib/store/publish-effects.server");
      await onProductUnpublished(String(h.product.id));
    }
    return { changed: true, row: h.product, audit_id: "visibility-audit-1" };
  });
  h.previewDelete.mockReset().mockResolvedValue({ diff: { deleted: { before: {}, after: null } }, diffHash: "valid-delete-preview-hash-0001" });
  h.confirmDelete.mockReset().mockResolvedValue({ outcome: "has_orders", changed: false, audit_id: null });
});

describe("022 T160 store handler propagation matrix", () => {
  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "price edit for supported product kind %s has one durable audit and is reflected by public projections",
    async (kind) => {
      h.product = product(kind);
      const result = await confirmedPriceEdit(
        { product_id: PRODUCT, patch: { price_cents: 14900 }, dry_run: false, trace_id: "qa-price-edit" } as never,
        ctx,
      );

      expect((result as any).isError).toBeUndefined();
      expect(h.product.price_cents).toBe(14900);
      expect(h.auditRows.filter((row) => row.entity_id === PRODUCT || row.source === "authority")).toHaveLength(1);

      const feed = await loadFeedItems();
      expect(feed.error).toBe(false);
      if (kind === "physical") {
        expect(feed.items).toHaveLength(1);
        expect(feed.items[0].price).toBe("149.00 MYR");
      } else {
        expect(feed.items).toHaveLength(0);
        expect(feed.skipped[0]?.reason).toContain("non-shippable product_kind");
      }

      const graph = buildProductJsonLd(
        {
          slug: h.product.slug,
          title: h.product.title,
          description: h.product.description,
          currency: h.product.currency,
          priceCents: h.product.price_cents,
          minPriceCents: h.product.price_cents,
          maxPriceCents: h.product.price_cents,
          offerCount: 1,
          totalStock: 4,
          productKind: kind,
          billingModel: "one_time",
          externalUrl: h.product.external_url,
          imageUrl: IMAGE,
        },
        { url: `https://ilwirsports.app/product/${h.product.slug}` },
      );
      const offer = (graph[0] as any).offers;
      expect(offer.lowPrice ?? offer.price).toBe("149.00");
      expect(offer.highPrice ?? offer.price).toBe("149.00");
    },
  );

  it("keeps merchant stock verification when public availability is absent or zero", async () => {
    h.product = product("physical");
    delete h.product.product_variants[0].available;
    const unverified = await loadFeedItems();
    expect(unverified.error).toBe(false);
    expect(unverified.items).toHaveLength(0);
    expect(unverified.skipped).toContainEqual(
      expect.objectContaining({
        reason: "sellable availability unverified",
      }),
    );

    h.product.product_variants[0].available = 0;
    const fullyReserved = await loadFeedItems();
    expect(fullyReserved.error).toBe(false);
    expect(fullyReserved.items).toHaveLength(1);
    expect(fullyReserved.items[0].availability).toBe("out_of_stock");
    expect(h.product.product_variants[0].stock).toBe(4);
  });

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "projects a %s price edit to grid/search, PDP/SEO, merchant feeds, sitemap, and admin views",
    async (kind) => {
    h.product = product(kind);
    const result = await confirmedPriceEdit(
      { product_id: PRODUCT, patch: { price_cents: 14900 }, dry_run: false, trace_id: "qa-all-projections" } as never,
      ctx,
    );
    expect((result as any).isError).toBeUndefined();
    // The product mutation is audited once by the authority; the live price change also records its reason (m10).
    expect(h.auditRows.filter((row) => row.source === "authority")).toHaveLength(1);
    expect(h.auditRows.filter((row) => row.action === "store.live_price_change")).toHaveLength(1);

    const { listProducts, getProduct } = await import("@/lib/store.functions");
    const { getProductSeo } = await import("@/lib/store-public.functions");
    const grid = await (listProducts as any).__handler({
      data: { q: "ILWIR", sort: "new", limit: 40 },
    });
    const pdp = await (getProduct as any).__handler({ data: { slug: h.product.slug } });
    const seo = await (getProductSeo as any).__handler({ data: { slug: h.product.slug } });

    expect(grid[0]).toMatchObject({ id: PRODUCT, price_cents: 14900 });
    expect(pdp.product).toMatchObject({ id: PRODUCT, price_cents: 14900 });
    expect(seo).toMatchObject({ slug: h.product.slug, price_cents: 14900 });
    expect(h.publicQueries).toContainEqual({
      table: "store_public_products",
      op: "ilike",
      column: "title",
      value: "%ILWIR%",
    });

    if (kind !== "external_link") {
      const quote = await resolveCommerceQuote(
        quoteClient() as never,
        { items: [{ variant_id: VARIANT, quantity: 1 }], shipping_country: "MY" },
        "shopper-1",
      );
      expect(quote.lines[0]).toMatchObject({ product_id: PRODUCT, unit_price_cents: 14900 });
    }

    const googleRoute = (await import("@/routes/api.public.store-feed.google[.]xml")).Route as any;
    const metaRoute = (await import("@/routes/api.public.store-feed.meta[.]csv")).Route as any;
    const tiktokRoute = (await import("@/routes/api.public.store-feed.tiktok[.]csv")).Route as any;
    const request = new Request("https://ilwirsports.app/api/public/store-feed/catalog");
    const googleResponse = await googleRoute.options.server.handlers.GET({ request });
    const metaResponse = await metaRoute.options.server.handlers.GET({ request });
    const tiktokResponse = await tiktokRoute.options.server.handlers.GET({ request });
    const googleBody = await googleResponse.text();
    const metaBody = await metaResponse.text();
    const tiktokBody = await tiktokResponse.text();
    if (kind === "physical") {
      expect(googleBody).toContain("<g:price>149.00 MYR</g:price>");
      expect(metaBody).toContain("149.00 MYR");
      expect(tiktokBody).toContain("149.00 MYR");
    } else {
      expect(googleBody).not.toContain("<g:price>149.00 MYR</g:price>");
      expect(metaBody).not.toContain("149.00 MYR");
      expect(tiktokBody).not.toContain("149.00 MYR");
    }

    const sitemapRoute = (await import("@/routes/sitemap-products[.]xml")).Route as any;
    const sitemap = await sitemapRoute.options.server.handlers.GET();
    expect(await sitemap.text()).toContain("/product/ilwir-match-jersey");

    const adminList = await adminListProducts.handler({ status: "live", limit: 10 } as never, ctx);
      const detailFixture = countedDetailFixture();
      const adminDetail = await readCountedDetail(detailFixture);
    expect((adminList as any).structuredContent.products[0]).toMatchObject({ id: PRODUCT, price_cents: 14900 });
      expect(adminDetail).not.toMatchObject({ isError: true });
      const detail = detailOutput.parse(adminDetail.structuredContent).detail;
      expect(detail.product).toMatchObject({ id: PRODUCT, price_cents: 14900 });
      expect(detail.evidence).toMatchObject({
        variants_count: 1,
        images_count: 2,
        parent_rechecked: true,
      });
      expect(detailFixture.reads.every((read) => read.exact)).toBe(true);
      expect(detailFixture.writes).toEqual([]);
    },
  );

  it("does not admit an external_link product into the ILWIR cart quote", async () => {
    h.product = product("external_link");
    const updated = await confirmedPriceEdit(
      { product_id: PRODUCT, patch: { price_cents: 14900 }, dry_run: false, trace_id: "qa-link-price" } as never,
      ctx,
    );
    expect((updated as any).isError).toBeUndefined();
    await expect(resolveCommerceQuote(
      quoteClient() as never,
      { items: [{ variant_id: VARIANT, quantity: 1 }], shipping_country: "MY" },
      "shopper-1",
    )).rejects.toThrow("QUOTE_ITEMS_UNAVAILABLE");
  });

  it("does not price an inherited variant as zero in the public SEO projection", async () => {
    const { getProductSeo } = await import("@/lib/store-public.functions");
    const seo = await (getProductSeo as any).__handler({ data: { slug: h.product.slug } });
    expect(seo).toMatchObject({ min_price_cents: 12900, max_price_cents: 12900 });
  });

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "publishing a %s product queues Article Brain without a low-value public template",
    async (kind) => {
      h.product = { ...product(kind), metadata: { launched_at: "2026-10-01T00:00:00.000Z" } };
      const { onProductPublished, onProductUnpublished } = await import("@/lib/store/publish-effects.server");
      const published = await onProductPublished(PRODUCT);
      expect(published.steps.article).toBe("queued");
      expect(h.articles).toHaveLength(0);
      expect(h.articlePlans).toHaveLength(1);
      expect(h.articlePlans[0]).toMatchObject({
        topic_key: `product:${PRODUCT}`,
        kind: "product",
        state: "research",
        last_action: "product_published",
      });
      const articleSitemap = (await import("@/routes/sitemap-articles[.]xml")).Route as any;
      const before = await articleSitemap.options.server.handlers.GET();
      expect(await before.text()).not.toContain("/blog/" + h.product.slug);
      const unpublished = await onProductUnpublished(PRODUCT);
      expect(unpublished.steps.article).toEqual({ drafted: 0, preserved: 0 });
      expect(h.articles).toHaveLength(0);
    },
  );

  it("never unpublishes or silently replaces manual or locked product articles", async () => {
    h.product = { ...product("physical"), metadata: { launched_at: "2026-10-01T00:00:00.000Z" } };
    const stamp = "2026-11-20T00:00:00.000Z";
    h.articles = [
      { id: "auto-1", product_id: PRODUCT, slug: "auto-kit", status: "published",
        metadata: { auto: true, article_agent: "product" }, updated_at: stamp },
      { id: "manual-1", product_id: PRODUCT, slug: "manual-kit", status: "published",
        metadata: { auto: false }, updated_at: stamp },
      { id: "locked-1", product_id: PRODUCT, slug: "locked-kit", status: "published",
        metadata: { auto: true, manual_lock: true }, updated_at: stamp },
      { id: "unknown-1", product_id: PRODUCT, slug: "unknown-kit", status: "published",
        metadata: {}, updated_at: stamp },
    ];
    const { onProductUnpublished } = await import("@/lib/store/publish-effects.server");
    const removed = await onProductUnpublished(PRODUCT);
    expect(removed.steps.article).toEqual({ drafted: 1, preserved: 3 });
    expect(h.articles.map((a) => [a.id, a.status])).toEqual([
      ["auto-1", "draft"], ["manual-1", "published"],
      ["locked-1", "published"], ["unknown-1", "published"],
    ]);
  });

  it("leaves an existing locked draft unchanged during product publication", async () => {
    h.product = { ...product("physical"), metadata: { launched_at: "2026-10-01T00:00:00.000Z" } };
    h.articles = [{ id: "owner-article", product_id: PRODUCT, slug: "owner-article",
      status: "draft", metadata: { manual_lock: true, auto: false },
      updated_at: "2026-11-20T00:00:00.000Z" }];
    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    const result = await onProductPublished(PRODUCT);
    expect(result.steps.article).toBe("existing_article_preserved");
    expect(h.articles[0].status).toBe("draft");
    expect(h.articlePlans).toHaveLength(0);
  });

  it("legacy admin visibility sync queues publication and only withdraws unlocked auto articles", async () => {
    h.product = { ...product("physical"), metadata: { launched_at: "2026-10-01T00:00:00.000Z" } };
    const { syncProductArticleVisibility } = await import("@/lib/store/publish-effects.server");
    const queued = await syncProductArticleVisibility(h.product.slug, true);
    expect(queued).toMatchObject({ changed: 0, reason: "queued" });
    expect(h.articles).toHaveLength(0);
    expect(h.articlePlans).toHaveLength(1);

    const stamp = "2026-11-20T00:00:00.000Z";
    h.articles = [
      { id: "auto-2", product_id: PRODUCT, status: "published", slug: "auto-2",
        metadata: { auto: true, article_agent: "product" }, updated_at: stamp },
      { id: "manual-2", product_id: PRODUCT, status: "published", slug: "manual-2",
        metadata: { auto: false }, updated_at: stamp },
    ];
    const withdrawn = await syncProductArticleVisibility(h.product.slug, false);
    expect(withdrawn).toMatchObject({ changed: 1 });
    expect(h.articles[0].status).toBe("draft");
    expect(h.articles[1].status).toBe("published");
  });

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "MCP media add/remove/reorder/primary/alt actions update the %s PDP, JSON-LD, and physical feed projection",
    async (kind) => {
      h.product = product(kind);
      const actions = [
        { action: "add", image_url: "https://cdn.ilwirsports.app/jersey-front.webp", alt: "Jersey front" },
        { action: "set_alt", image_id: "image-1", alt: "Updated match jersey" },
        { action: "reorder", image_ids: ["image-2", "image-1", "image-added"] },
        { action: "make_primary", image_id: "image-added" },
        { action: "remove", image_id: "image-2" },
      ] as const;

      for (const action of actions) {
        const beforeAuditCount = h.auditRows.filter((row) => row.source === "authority").length;
        const preview = await manageMedia.handler(
          { product_id: PRODUCT, ...action, confirm: false } as never,
          ctx,
        );
        expect((preview as any).structuredContent.confirmation_required).toBe(true);
        const applied = await manageMedia.handler(
          { product_id: PRODUCT, ...action, confirm: true, diff_hash: "valid-media-preview-hash-0001" } as never,
          ctx,
        );
        expect((applied as any).isError).toBeUndefined();
        expect(h.auditRows.filter((row) => row.source === "authority")).toHaveLength(beforeAuditCount + 1);

        const { getProduct } = await import("@/lib/store.functions");
        const pdp = await (getProduct as any).__handler({ data: { slug: h.product.slug } });
        const primary = h.product.product_images.slice().sort((a: any, b: any) => a.position - b.position)[0];
        expect(pdp.product.product_images[0]).toMatchObject({ id: primary.id, url: primary.url, alt: primary.alt });
        const graph = buildProductJsonLd(
          {
            slug: h.product.slug,
            title: h.product.title,
            currency: h.product.currency,
            priceCents: h.product.price_cents,
            minPriceCents: h.product.price_cents,
            maxPriceCents: h.product.price_cents,
            offerCount: 1,
            totalStock: 4,
            productKind: kind,
            billingModel: "one_time",
            externalUrl: h.product.external_url,
            imageUrl: pdp.product.product_images[0].url,
          },
          { url: `https://ilwirsports.app/product/${h.product.slug}` },
        );
        expect((graph[0] as any).image).toBe(primary.url);
        const feed = await loadFeedItems();
        if (kind === "physical") expect(feed.items[0]?.imageLink).toBe(primary.url);
        else expect(feed.items).toHaveLength(0);
      }
      expect(h.product.product_images).toHaveLength(2);
    },
  );

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "MCP variant replacement updates %s PDP stock/price, SEO ranges, eligible quote and feed, and one audit",
    async (kind) => {
      h.product = product(kind);
      const variants = [{ id: VARIANT, sku: "ILWIR-M", size: "M", color: "black", stock: 7, price_cents: 14900 }];
      const preview = await setVariants.handler(
        { product_id: PRODUCT, variants, clear: false, confirm: false } as never,
        ctx,
      );
      expect((preview as any).structuredContent.confirmation_required).toBe(true);
      const applied = await setVariants.handler(
        {
          product_id: PRODUCT,
          variants,
          clear: false,
          confirm: true,
          diff_hash: "valid-variants-preview-hash-0001",
        } as never,
        ctx,
      );
      expect((applied as any).isError).toBeUndefined();
      expect(h.auditRows.filter((row) => row.source === "authority")).toHaveLength(1);

      const { listProducts, getProduct } = await import("@/lib/store.functions");
      const { getProductSeo } = await import("@/lib/store-public.functions");
      const grid = await (listProducts as any).__handler({ data: { q: "ILWIR", sort: "new", limit: 40 } });
      const pdp = await (getProduct as any).__handler({ data: { slug: h.product.slug } });
      const seo = await (getProductSeo as any).__handler({ data: { slug: h.product.slug } });
      expect(grid[0].total_stock).toBe(7);
      expect(pdp.product.product_variants[0]).toMatchObject({ id: VARIANT, stock: 7, price_cents: 14900 });
      expect(seo).toMatchObject({ min_price_cents: 14900, max_price_cents: 14900 });

      const graph = buildProductJsonLd(
        {
          slug: h.product.slug,
          title: h.product.title,
          description: h.product.description,
          currency: h.product.currency,
          priceCents: h.product.price_cents,
          minPriceCents: seo.min_price_cents,
          maxPriceCents: seo.max_price_cents,
          offerCount: 1,
          totalStock: 7,
          productKind: kind,
          billingModel: "one_time",
          externalUrl: h.product.external_url,
          imageUrl: IMAGE,
        },
        { url: `https://ilwirsports.app/product/${h.product.slug}` },
      );
      const offers = (graph[0] as any).offers;
      // External-link JSON-LD has one off-site Offer at the product display price;
      // it does not publish an ILWIR variant range or checkout price.
      const expectedSchemaPrice = kind === "external_link" ? "129.00" : "149.00";
      expect(offers.lowPrice ?? offers.price).toBe(expectedSchemaPrice);
      expect(offers.highPrice ?? offers.price).toBe(expectedSchemaPrice);

      if (kind !== "external_link") {
        const quote = await resolveCommerceQuote(
          quoteClient(14900),
          { items: [{ variant_id: VARIANT, quantity: 1 }], shipping_country: "MY" },
          "shopper-1",
        );
        expect(quote.lines[0]).toMatchObject({ product_id: PRODUCT, unit_price_cents: 14900 });
      }
      const feed = await loadFeedItems();
      if (kind === "physical") expect(feed.items[0]).toMatchObject({ price: "149.00 MYR", availability: "in_stock" });
      else expect(feed.items).toHaveLength(0);
      const productSitemap = (await import("@/routes/sitemap-products[.]xml")).Route as any;
      expect(await (await productSitemap.options.server.handlers.GET()).text()).toContain(`/product/${h.product.slug}`);
    },
  );

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "MCP unpublish hides a %s product, drafts its auto article, and removes both sitemap entries",
    async (kind) => {
      h.product = product(kind);
      h.articles = [{
        id: "article-1",
        product_id: PRODUCT,
        slug: "ilwir-match-jersey",
        title: "ILWIR Match Jersey",
        status: "published",
        published_at: "2026-10-01T00:00:00.000Z",
        updated_at: "2026-10-01T00:00:00.000Z",
          metadata: { auto: true, article_agent: "product" },
      }];
      const preview = await setProductActive.handler(
        { product_id: PRODUCT, mode: "unpublish", confirm: false } as never,
        ctx,
      );
      const applied = await setProductActive.handler(
        {
          product_id: PRODUCT,
          mode: "unpublish",
          confirm: true,
          diff_hash: (preview as any).structuredContent.diff_hash,
        } as never,
        ctx,
      );
      expect((applied as any).isError).toBeUndefined();
      expect(h.product).toMatchObject({ is_active: false, status: "draft", catalog_visible: false });
      expect(h.articles[0].status).toBe("draft");
      expect(h.auditRows.filter((row) => row.source === "authority" && row.action === "store.product_visibility")).toHaveLength(1);

      const { listProducts, getProductSeo } = await import("@/lib/store.functions").then(async (store) => ({
        listProducts: store.listProducts,
        getProductSeo: (await import("@/lib/store-public.functions")).getProductSeo,
      }));
      const grid = await (listProducts as any).__handler({ data: { q: "ILWIR", sort: "new", limit: 40 } });
      const seo = await (getProductSeo as any).__handler({ data: { slug: h.product.slug } });
      expect(grid).toHaveLength(0);
      expect(seo).toBeNull();
      const { getProduct } = await import("@/lib/store.functions");
      await expect((getProduct as any).__handler({ data: { slug: h.product.slug } })).rejects.toThrow("Product not found");
      const productRoute = (await import("@/routes/_tabs.product.$slug")).Route as any;
      const head = productRoute.options.head({ params: { slug: h.product.slug }, loaderData: seo });
      expect(head.meta).toContainEqual({ name: "robots", content: "noindex,follow" });
      const feed = await loadFeedItems();
      expect(feed.items).toHaveLength(0);
      await expect(resolveCommerceQuote(
        quoteClient(),
        { items: [{ variant_id: VARIANT, quantity: 1 }], shipping_country: "MY" },
        "shopper-1",
      )).rejects.toThrow("QUOTE_ITEMS_UNAVAILABLE");
      const productSitemap = (await import("@/routes/sitemap-products[.]xml")).Route as any;
      const articleSitemap = (await import("@/routes/sitemap-articles[.]xml")).Route as any;
      expect(await (await productSitemap.options.server.handlers.GET()).text()).not.toContain(`/product/${h.product.slug}`);
      expect(await (await articleSitemap.options.server.handlers.GET()).text()).not.toContain("/blog/ilwir-match-jersey");
    },
  );

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "archiving a %s product also withdraws its auto article from public SEO",
    async (kind) => {
      h.product = product(kind);
      h.articles = [{
        id: "article-1",
        product_id: PRODUCT,
        slug: "ilwir-match-jersey",
        title: "ILWIR Match Jersey",
        status: "published",
        published_at: "2026-10-01T00:00:00.000Z",
        updated_at: "2026-10-01T00:00:00.000Z",
          metadata: { auto: true, article_agent: "product" },
      }];
      const preview = await setProductActive.handler(
        { product_id: PRODUCT, mode: "archive", confirm: false } as never,
        ctx,
      );
      const applied = await setProductActive.handler(
        {
          product_id: PRODUCT,
          mode: "archive",
          confirm: true,
          diff_hash: (preview as any).structuredContent.diff_hash,
        } as never,
        ctx,
      );
      expect((applied as any).isError).toBeUndefined();
      expect(h.product).toMatchObject({ is_active: false, status: "archived", catalog_visible: false });
      expect(h.articles[0].status).toBe("draft");
    },
  );

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "MCP restore leaves an archived %s product hidden and its article draft",
    async (kind) => {
      h.product = product(kind, {
        is_active: false,
        status: "archived",
        catalog_visible: false,
        archived_at: "2026-10-22T00:00:00.000Z",
      });
      h.articles = [{
        id: "article-1",
        product_id: PRODUCT,
        slug: "ilwir-match-jersey",
        title: "ILWIR Match Jersey",
        status: "draft",
        metadata: { auto: true },
      }];
      const preview = await setProductActive.handler(
        { product_id: PRODUCT, mode: "restore", confirm: false } as never,
        ctx,
      );
      const applied = await setProductActive.handler(
        {
          product_id: PRODUCT,
          mode: "restore",
          confirm: true,
          diff_hash: (preview as any).structuredContent.diff_hash,
        } as never,
        ctx,
      );
      expect((applied as any).isError).toBeUndefined();
      expect(h.product).toMatchObject({ is_active: false, status: "draft", catalog_visible: false, archived_at: null });
      expect(h.articles[0].status).toBe("draft");
      const { listProducts } = await import("@/lib/store.functions");
      expect(await (listProducts as any).__handler({ data: { q: "ILWIR", sort: "new", limit: 40 } })).toHaveLength(0);
      const { getProductSeo } = await import("@/lib/store-public.functions");
      const seo = await (getProductSeo as any).__handler({ data: { slug: h.product.slug } });
      const productRoute = (await import("@/routes/_tabs.product.$slug")).Route as any;
      const head = productRoute.options.head({ params: { slug: h.product.slug }, loaderData: seo });
      expect(head.meta).toContainEqual({ name: "robots", content: "noindex,follow" });
      expect(await loadFeedItems()).toMatchObject({ items: [] });
      const productSitemap = (await import("@/routes/sitemap-products[.]xml")).Route as any;
      expect(await (await productSitemap.options.server.handlers.GET()).text()).not.toContain(`/product/${h.product.slug}`);
    },
  );

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "MCP refuses to delete a %s product with order history and leaves its public projection intact",
    async (kind) => {
      h.product = product(kind);
      const preview = await deleteProduct.handler({ product_id: PRODUCT, confirm: false } as never, ctx);
      const refused = await deleteProduct.handler(
        {
          product_id: PRODUCT,
          confirm: true,
          diff_hash: (preview as any).structuredContent.diff_hash,
        } as never,
        ctx,
      );
      expect((refused as any).structuredContent.error.code).toBe("has_orders");
      expect(h.product).toMatchObject({ id: PRODUCT, status: "published", is_active: true });
      const { listProducts } = await import("@/lib/store.functions");
      expect(await (listProducts as any).__handler({ data: { q: "ILWIR", sort: "new", limit: 40 } })).toHaveLength(1);
    },
  );

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "draft creation for %s leaves the item private and one product authority audit row",
    async (kind) => {
      const input: Record<string, unknown> = {
        title: "ILWIR Match Jersey",
        slug: "ilwir-match-jersey",
        price_cents: 12900,
        currency: "MYR",
        product_kind: kind,
      };
      if (kind === "power_up") input.metadata = { power_up: { multiplier: 1.5, duration_hours: 24 } };
      if (kind === "external_link") input.external_url = "https://partner.example/product";
      const result = await createDraft.handler(input as never, ctx);

      expect((result as any).isError).toBeUndefined();
      expect(h.product.product_kind).toBe(kind);
      expect(h.auditRows.filter((row) => row.source === "authority" || row.source === "tool-helper")).toHaveLength(1);
      const { listProducts } = await import("@/lib/store.functions");
      expect(await (listProducts as any).__handler({ data: { q: "ILWIR", sort: "new", limit: 40 } })).toHaveLength(0);
    },
  );

  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "confirmed MCP publication makes a %s PDP public and queues gated Article Brain research",
    async (kind) => {
      h.product = product(kind, {
        is_active: false,
        status: "draft",
        catalog_visible: false,
        metadata: {
          launched_at: "2026-10-01T00:00:00.000Z",
          seo_title: "ILWIR Match Jersey",
          seo_description: "Verified match jersey details.",
          seo_keywords: ["ILWIR"],
        },
        faq: [{ q: "Sizes?", a: "See the verified sizes on this page." }],
        pillars: ["Respect"],
      });
      h.publishProduct.mockImplementation(async (input: Record<string, unknown>) => {
        h.auditRows.push({ source: "authority", action: "store.product_publish" });
        h.product = { ...h.product, is_active: true, status: "published", catalog_visible: true };
        h.publishInput = input;
        const { onProductPublished } = await import("@/lib/store/publish-effects.server");
        await onProductPublished(PRODUCT);
        return h.product;
      });

      const preview = await publishWithConfirmation.handler({ product_id: PRODUCT } as never, ctx);
      expect((preview as any).structuredContent.publishable).toBe(true);
      const result = await publishWithConfirmation.handler(
        { product_id: PRODUCT, confirm_token: "confirmed-token-1", trace_id: "qa-publish" } as never,
        ctx,
      );

      expect((result as any).isError).toBeUndefined();
      expect(h.publishProduct).toHaveBeenCalledWith(
        { productId: PRODUCT, idempotencyKey: "confirmed-token-1" },
        expect.anything(),
      );
      expect(h.product).toMatchObject({ is_active: true, status: "published", catalog_visible: true });
      expect(h.articles).toHaveLength(0);
      expect(h.articlePlans).toHaveLength(1);
      expect(h.articlePlans[0]).toMatchObject({ state: "research", last_action: "product_published" });
      expect(h.auditRows.filter((row) => row.source === "authority" && row.action === "store.product_publish")).toHaveLength(1);
      const { listProducts, getProduct } = await import("@/lib/store.functions");
      const { getProductSeo } = await import("@/lib/store-public.functions");
      const grid = await (listProducts as any).__handler({ data: { q: "ILWIR", sort: "new", limit: 40 } });
      const pdp = await (getProduct as any).__handler({ data: { slug: h.product.slug } });
      const seo = await (getProductSeo as any).__handler({ data: { slug: h.product.slug } });
      expect(grid[0]).toMatchObject({ id: PRODUCT, status: "published" });
      expect(pdp.product).toMatchObject({ id: PRODUCT, status: "published" });
      expect(seo).toMatchObject({ slug: h.product.slug, status: "published" });
      const productRoute = (await import("@/routes/_tabs.product.$slug")).Route as any;
      const head = productRoute.options.head({ params: { slug: h.product.slug }, loaderData: seo });
      expect(head.meta).toContainEqual({ name: "robots", content: "index,follow" });
      const feed = await loadFeedItems();
      if (kind === "physical") expect(feed.items[0]?.price).toBe("129.00 MYR");
      else expect(feed.items).toHaveLength(0);
      if (kind !== "external_link") {
        const quote = await resolveCommerceQuote(
          quoteClient(),
          { items: [{ variant_id: VARIANT, quantity: 1 }], shipping_country: "MY" },
          "shopper-1",
        );
        expect(quote.lines[0]).toMatchObject({ product_id: PRODUCT, unit_price_cents: 12900 });
      }
      const productSitemap = (await import("@/routes/sitemap-products[.]xml")).Route as any;
      const articleSitemap = (await import("@/routes/sitemap-articles[.]xml")).Route as any;
      expect(await (await productSitemap.options.server.handlers.GET()).text()).toContain(`/product/${h.product.slug}`);
      // A catalog publish is not an editorial quality verdict: no blog until Article Brain passes.
      expect(await (await articleSitemap.options.server.handlers.GET()).text()).not.toContain("/blog/ilwir-match-jersey");
    },
  );

  it("maps only the package slot unique violation to a safe package_slot_taken refusal", async () => {
    h.confirmVariantPackages.mockRejectedValue(
      Object.assign(new Error("Unique constraint violation"), {
        code: "23505",
        constraint: "product_variants_package_size_color_unique",
      }),
    );
    const result = await managePackages.handler(
      {
        product_id: PRODUCT,
        action: "link",
        variant_ids: ["00000000-0000-4000-8000-0000000000a1"],
        package_id: "00000000-0000-4000-8000-0000000000c1",
        confirm: true,
        diff_hash: "valid-preview-hash-0001",
      } as never,
      ctx,
    );

    expect((result as any).structuredContent.error.code).toBe("package_slot_taken");
    expect((result as any).structuredContent.error.message).toMatch(/package.*size.*color/i);
    expect((result as any).structuredContent.error.message).not.toContain("product_variants_package_size_color_unique");
  });

  it("does not mislabel an unrelated unique violation as a package slot collision", async () => {
    h.confirmVariantPackages.mockRejectedValue(
      Object.assign(new Error("Unique constraint violation"), {
        code: "23505",
        constraint: "products_sku_unique",
      }),
    );
    const result = await managePackages.handler(
      {
        product_id: PRODUCT,
        action: "link",
        variant_ids: ["00000000-0000-4000-8000-0000000000a1"],
        package_id: "00000000-0000-4000-8000-0000000000c1",
        confirm: true,
        diff_hash: "valid-preview-hash-0001",
      } as never,
      ctx,
    );

    expect((result as any).structuredContent.error.code).not.toBe("package_slot_taken");
    expect((result as any).structuredContent.error.message).not.toContain("products_sku_unique");
  });

  it("attaching an uploaded digital file leaves exactly the authority's audit row", async () => {
    const header = new Uint8Array(512).fill(65);
    header.set(new TextEncoder().encode("%PDF-1.7"));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(header, {
      status: 206, headers: { "content-range": "bytes 0-511/1024" },
    })));
    const result = await attachDigitalAsset.handler(
      { product_id: PRODUCT, storage_path: `digital/${PRODUCT}/lesson.pdf`, filename: "lesson.pdf", trace_id: "qa-digital-asset" } as never,
      ctx,
    );

    expect((result as any).isError).toBeUndefined();
    expect(h.auditRows.filter((row) => row.action === "store.product_asset_attach")).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});

describe("022 counted product detail fixture controls", () => {
  it("preserves FREE digital readiness and keeps the counted fixture isolated", async () => {
    h.product = product("digital_download", {
      billing_model: "free",
      price_cents: 0,
      currency: null,
    });
    const before = JSON.stringify(h.product);
    const fixture = countedDetailFixture();
    const result = await readCountedDetail(fixture);
    expect(result).not.toMatchObject({ isError: true });
    const detail = detailOutput.parse(result.structuredContent).detail;
    expect(detail.readiness).toMatchObject({
      has_price: true,
      has_digital_asset: true,
      in_stock: true,
    });
    expect(detail.evidence).toMatchObject({ current_asset: "present", current_asset_count: 1 });
    expect(fixture.reads.filter((read) => read.table === "products")).toHaveLength(2);
    expect(fixture.reads.every((read) => read.exact && !read.columns.includes("*"))).toBe(true);
    expect(fixture.writes).toEqual([]);
    expect(JSON.stringify(h.product)).toBe(before);
    expect(h.detailBoundary).toBeNull();
    expect(h.auditRows).toEqual([]);
  });

  it.each([
    ["missing error", { data: [], count: 0 }],
    ["false error", { data: [], error: false, count: 0 }],
    ["missing count", { data: [], error: null }],
    ["inherited receipt", Object.create({ data: [], error: null, count: 0 })],
  ] as const)("refuses a %s parent receipt before reading children", async (_name, response) => {
    const fixture = countedDetailFixture();
    fixture.controls.products = { response };
    expectDetailFailure(await readCountedDetail(fixture), "read_incomplete");
    expect(fixture.reads.map((read) => read.table)).toEqual(["products"]);
    expect(fixture.writes).toEqual([]);
  });

  it.each(["product_variants", "product_images"] as const)(
    "refuses a truncated %s cohort without a zero-value success",
    async (table) => {
      const fixture = countedDetailFixture();
      // The fake computes the full matching count before applying this cap.
      fixture.controls[table] = { cap: 0 };
      expectDetailFailure(await readCountedDetail(fixture), "read_incomplete");
      expect(fixture.reads.some((read) => read.table === table && read.exact)).toBe(true);
      expect(fixture.writes).toEqual([]);
    },
  );

  it("refuses failed or malformed current-asset evidence instead of reporting no asset", async () => {
    h.product = product("digital_download");
    const fixture = countedDetailFixture();
    fixture.controls.product_digital_assets = {
      response: { data: null, error: { message: DETAIL_PRIVATE }, count: null },
    };
    expectDetailFailure(await readCountedDetail(fixture), "asset_check_failed");
    fixture.controls.product_digital_assets = { response: { data: [], error: false, count: 0 } };
    expectDetailFailure(await readCountedDetail(fixture), "read_incomplete");
    expect(fixture.writes).toEqual([]);
  });

  it("refuses a changed parent even when the returned ID and count are unchanged", async () => {
    const fixture = countedDetailFixture();
    fixture.controls.products = {
      respond: (read, selected, count) => ({
        data: selected.map((row) =>
          read.attempt === 2 ? { ...row, title: "Changed after child reads" } : row,
        ),
        error: null,
        count,
      }),
    };
    expectDetailFailure(await readCountedDetail(fixture), "read_incomplete");
    expect(fixture.reads.filter((read) => read.table === "products")).toHaveLength(2);
    expect(fixture.writes).toEqual([]);
  });
});
