import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import createDraft from "@/lib/mcp/tools/store-create-product-draft";
import updateLive from "@/lib/mcp/tools/store-update-live-product";
import publishWithConfirmation from "@/lib/mcp/tools/store-publish-product-with-confirmation";
import managePackages from "@/lib/mcp/tools/store-manage-product-packages";
import attachDigitalAsset from "@/lib/mcp/tools/store-attach-digital-asset";
import { loadFeedItems } from "@/lib/store-feed.server";
import { buildProductJsonLd } from "@/lib/store/product-jsonld";

const h = vi.hoisted(() => ({
  product: {} as Record<string, any>,
  auditRows: [] as Array<Record<string, unknown>>,
  updateProductDraft: vi.fn(),
  createProductDraft: vi.fn(),
  publishProduct: vi.fn(),
  publishInput: undefined as unknown,
  confirmVariantPackages: vi.fn(),
  attachDigitalAsset: vi.fn(),
  adminAudit: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => {
  const query = (table: string) => {
    const q: any = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: async () => ({ data: [], error: null }),
      maybeSingle: async () => ({ data: table === "products" ? h.product : null, error: null }),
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
      from: (table: string) => query(table),
      storage: {
        from: () => ({
          list: async () => ({ data: [{ name: "lesson.pdf", metadata: { size: 1024, mimetype: "application/pdf" } }], error: null }),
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
  StaffAccessError: class StaffAccessError extends Error {},
  PublishNotReadyError: class PublishNotReadyError extends Error {
    reasons: string[] = [];
  },
}));

vi.mock("@/lib/mcp/tools/_store-publish-confirm", () => ({
  fingerprintPublishState: vi.fn(() => "stable-fingerprint"),
  issuePublishConfirmToken: vi.fn(() => "confirmed-token-1"),
  verifyPublishConfirmToken: vi.fn(() => ({ ok: true })),
}));

vi.mock("@/lib/store-public-client.server", () => ({ getPublicStoreClient: vi.fn(() => ({})) }));
vi.mock("@/lib/store-public-catalogue.server", () => ({
  PUBLIC_PRODUCTS_VIEW: "store_public_products",
  readPublicProductRows: vi.fn(async () => [h.product]),
  hydratePublicProductChildren: vi.fn(async (_client: unknown, rows: unknown[]) => rows),
}));

const PRODUCT = "00000000-0000-4000-8000-000000000010";
const IMAGE = "https://cdn.ilwirsports.app/jersey.webp";
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

function product(kind: string) {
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
    preorder: false,
    metadata: {},
    product_images: [{ url: IMAGE, alt: "ILWIR match jersey" }],
    product_variants: [{ id: "variant-1", size: "M", color: "black", stock: 4, price_cents: null }],
  };
}

beforeEach(() => {
  h.product = product("physical");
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
});

describe("022 T160 store handler propagation matrix", () => {
  it.each(["physical", "power_up", "digital_download", "external_link"])(
    "price edit for supported product kind %s has one durable audit and is reflected by public projections",
    async (kind) => {
      h.product = product(kind);
      const result = await updateLive.handler(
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

  it("draft creation leaves exactly the product authority's audit row", async () => {
    const result = await createDraft.handler(
      { title: "ILWIR Match Jersey", slug: "ilwir-match-jersey", price_cents: 12900, currency: "MYR", product_kind: "physical" } as never,
      ctx,
    );

    expect((result as any).isError).toBeUndefined();
    expect(h.auditRows.filter((row) => row.source === "authority" || row.source === "tool-helper")).toHaveLength(1);
  });

  it("confirmed publication uses the confirmation token as its idempotency key and leaves one audit row", async () => {
    await publishWithConfirmation.handler({ product_id: PRODUCT } as never, ctx);
    const result = await publishWithConfirmation.handler(
      { product_id: PRODUCT, confirm_token: "confirmed-token-1", trace_id: "qa-publish" } as never,
      ctx,
    );

    expect((result as any).isError).toBeUndefined();
    expect(h.publishProduct).toHaveBeenCalledWith(
      { productId: PRODUCT, idempotencyKey: "confirmed-token-1" },
      expect.anything(),
    );
    expect(h.auditRows.filter((row) => row.source === "authority" || row.source === "tool-helper")).toHaveLength(1);
  });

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
    const result = await attachDigitalAsset.handler(
      { product_id: PRODUCT, storage_path: `digital/${PRODUCT}/lesson.pdf`, filename: "lesson.pdf", trace_id: "qa-digital-asset" } as never,
      ctx,
    );

    expect((result as any).isError).toBeUndefined();
    expect(h.auditRows.filter((row) => row.action === "store.product_asset_attach")).toHaveLength(1);
  });
});
