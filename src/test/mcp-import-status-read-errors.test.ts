import { beforeEach, describe, expect, it, vi } from "vitest";
import { importStatusFor } from "@/lib/mcp/tools/_import-status";

const adminMocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  guardError: vi.fn((guard: { code: string; error: string }) => ({
    content: [{ type: "text" as const, text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  })),
  supabaseServiceRole: vi.fn(),
  jsonResult: vi.fn((payload: unknown) => ({
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  })),
  errorResult: vi.fn((message: string, code: string) => ({
    content: [{ type: "text" as const, text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  })),
}));

const previewMocks = vi.hoisted(() => ({
  extractProductImportPreview: vi.fn(),
}));

const normalizeMocks = vi.hoisted(() => ({
  normalizeImportedProduct: vi.fn(),
}));

const persistMocks = vi.hoisted(() => ({
  persistImportDraft: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_admin", () => adminMocks);
vi.mock("@/lib/product-import.functions", () => previewMocks);
vi.mock("@/lib/product-import-normalize", () => normalizeMocks);
vi.mock("@/lib/import-draft.server", () => persistMocks);

const requestId = "00000000-0000-0000-0000-000000000001";
const ctx = {
  isAuthenticated: () => true,
  getToken: () => "test-token",
  getUserId: () => "admin-user",
} as any;

function fakeSupabase(result: { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(result),
  };
  return { from: vi.fn().mockReturnValue(query) } as any;
}

describe("MCP import status read contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMocks.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-user" });
  });

  it("healthy row is a successful found result, not a read failure", async () => {
    const result = await importStatusFor(
      fakeSupabase({
        data: {
          id: requestId,
          slug: "draft-product",
          status: "draft",
          is_active: false,
          metadata: { import: { publish_blockers: ["supplier_price"] } },
        },
        error: null,
      }),
      requestId,
    );

    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        found: true,
        request_id: requestId,
        draft_id: requestId,
      }),
    });
  });

  it("a true absence is a successful not_found result, not a read failure", async () => {
    const result = await importStatusFor(fakeSupabase({ data: null, error: null }), requestId);

    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        found: false,
        status: "not_found",
        request_id: requestId,
      }),
    });
  });

  it("store_get_import_status exposes Supabase read failure as read_failed", async () => {
    adminMocks.supabaseServiceRole.mockReturnValue(
      fakeSupabase({ data: null, error: { message: "products read unavailable" } }),
    );
    const tool = (await import("@/lib/mcp/tools/store-get-import-status")).default;

    const response: any = await (tool as any).handler({ request_id: requestId }, ctx);

    expect(response.isError).toBe(true);
    expect(response.structuredContent?.error).toEqual({
      code: "read_failed",
      message: "products read unavailable",
    });
  });

  it("marketplace import stops before extraction and persistence on a status read error", async () => {
    adminMocks.supabaseServiceRole.mockReturnValue(
      fakeSupabase({ data: null, error: { message: "status query failed" } }),
    );
    const tool = (await import("@/lib/mcp/tools/store-import-marketplace-product")).default;

    const response: any = await (tool as any).handler(
      {
        url: "https://example.com/product",
        preferred_extractor: null,
        request_id: requestId,
      },
      ctx,
    );

    expect(response.isError).toBe(true);
    expect(response.structuredContent?.error?.code).toBe("read_failed");
    expect(previewMocks.extractProductImportPreview).not.toHaveBeenCalled();
    expect(persistMocks.persistImportDraft).not.toHaveBeenCalled();
  });

  it("retry import stops before the delegated importer on an original status read error", async () => {
    adminMocks.supabaseServiceRole.mockReturnValue(
      fakeSupabase({ data: null, error: { message: "original status query failed" } }),
    );
    const tool = (await import("@/lib/mcp/tools/store-retry-import")).default;

    const response: any = await (tool as any).handler(
      {
        url: "https://example.com/product",
        original_request_id: requestId,
        retry_request_id: "00000000-0000-0000-0000-000000000002",
        preferred_extractor: "apify_actor",
      },
      ctx,
    );

    expect(response.isError).toBe(true);
    expect(response.structuredContent?.error?.code).toBe("read_failed");
    expect(previewMocks.extractProductImportPreview).not.toHaveBeenCalled();
    expect(persistMocks.persistImportDraft).not.toHaveBeenCalled();
  });
});
