import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import attachProductMediaTool from "@/lib/mcp/tools/attach-product-media-with-confirmation";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  brandImageAssetForStore: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@/lib/brand-image-asset.server", () => ({
  brandImageAssetForStore: mocks.brandImageAssetForStore,
}));

const PRODUCT_ID = "00000000-0000-0000-0000-000000000001";
const IMAGE_URL = "https://example.com/source.png";
const STORED_PLAIN_URL = "https://storage.example.com/plain.webp";
const STORED_BRANDED_URL = "https://storage.example.com/branded.webp";

const adminContext = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
} as unknown as ToolContext;

const input = {
  product_id: PRODUCT_ID,
  image_url: IMAGE_URL,
  rights: "owned" as const,
  use_ilwir_frame: true,
  confirm: true,
  trace_id: null,
};

function configureMocks(
  duplicateResult: { data: unknown; error: unknown },
  lastResult: { data: unknown; error: unknown },
) {
  const productImagesMaybeSingle = vi
    .fn()
    .mockResolvedValueOnce(duplicateResult)
    .mockResolvedValueOnce(lastResult);
  const attached = {
    id: "image-1",
    url: STORED_BRANDED_URL,
    alt: "Jersey - ILWIR SPORTS",
    position: 0,
  };
  const productImagesInsert = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({
      single: vi.fn().mockResolvedValue({ data: attached, error: null }),
    }),
  });
  const storeAuditInsert = vi.fn().mockResolvedValue({ error: null });
  const productImagesQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: productImagesMaybeSingle,
    insert: productImagesInsert,
  };
  const productQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: {
        id: PRODUCT_ID,
        title: "Jersey",
        is_active: false,
        status: "draft",
        draft_of: null,
      },
      error: null,
    }),
  };
  const db = {
    from: vi.fn((table: string) => {
      if (table === "products") return productQuery;
      if (table === "product_images") return productImagesQuery;
      if (table === "store_audit_log") return { insert: storeAuditInsert };
      throw new Error(`Unexpected table: ${table}`);
    }),
  };

  mocks.createClient.mockImplementationOnce(() => ({
    rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
  }));
  mocks.createClient.mockImplementationOnce(() => db);
  mocks.brandImageAssetForStore.mockResolvedValue({
    plainUrl: STORED_PLAIN_URL,
    brandedUrl: STORED_BRANDED_URL,
    plainPath: "plain.webp",
    brandedPath: "branded.webp",
  });

  return { db, productImagesMaybeSingle, productImagesInsert, storeAuditInsert };
}

describe("attach_product_media_with_confirmation read boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns read_failed and does not insert when duplicate lookup errors", async () => {
    const { productImagesMaybeSingle, productImagesInsert } = configureMocks(
      { data: null, error: { message: "duplicate lookup failed" } },
      { data: null, error: null },
    );

    const result: any = await (attachProductMediaTool as any).handler(input, adminContext);

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("read_failed");
    expect(productImagesMaybeSingle).toHaveBeenCalledTimes(1);
    expect(productImagesInsert).not.toHaveBeenCalled();
  });

  it("returns read_failed and does not insert when last-position lookup errors", async () => {
    const { productImagesMaybeSingle, productImagesInsert } = configureMocks(
      { data: null, error: null },
      { data: null, error: { message: "position lookup failed" } },
    );

    const result: any = await (attachProductMediaTool as any).handler(input, adminContext);

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("read_failed");
    expect(productImagesMaybeSingle).toHaveBeenCalledTimes(2);
    expect(productImagesInsert).not.toHaveBeenCalled();
  });

  it("keeps empty lookup behavior and inserts the first image at position zero", async () => {
    const { productImagesInsert, storeAuditInsert } = configureMocks(
      { data: null, error: null },
      { data: null, error: null },
    );

    const result: any = await (attachProductMediaTool as any).handler(input, adminContext);

    expect(result.isError).toBeFalsy();
    expect(productImagesInsert).toHaveBeenCalledWith({
      product_id: PRODUCT_ID,
      url: STORED_BRANDED_URL,
      alt: "Jersey - ILWIR SPORTS",
      position: 0,
    });
    expect(storeAuditInsert).toHaveBeenCalledTimes(1);
  });
});
