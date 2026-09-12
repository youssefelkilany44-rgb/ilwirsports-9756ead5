import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import adminGetProductDetailTool from "@/lib/mcp/tools/admin-get-product-detail";
import adminDiagnoseProductTool from "@/lib/mcp/tools/admin-diagnose-product";
import generateProductPageDraftTool from "@/lib/mcp/tools/ilwir-generate-product-page-draft";
import generateProductMediaPlanTool from "@/lib/mcp/tools/ilwir-generate-product-media-plan";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  requireStaff: vi.fn(),
  guardError: vi.fn((guard: { code: string; error: string }) => ({
    content: [{ type: "text" as const, text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  })),
  guardStaffError: vi.fn((guard: { code: string; error: string }) => ({
    content: [{ type: "text" as const, text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  })),
  supabaseServiceRole: vi.fn(),
  supabaseForUser: vi.fn(),
  errorResult: vi.fn((message: string, code = "tool_error") => ({
    content: [{ type: "text" as const, text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  })),
  jsonResult: vi.fn((payload: unknown, structuredKey?: string) => ({
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: structuredKey ? { [structuredKey]: payload } : payload,
  })),
  buildIlwirStoreMediaPlan: vi.fn(() => ({ shots: [] })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => mocks);
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: mocks.requireStaff,
  guardStaffError: mocks.guardStaffError,
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));
vi.mock("@/lib/ilwir-store-brand", () => ({
  buildIlwirStoreMediaPlan: mocks.buildIlwirStoreMediaPlan,
  ILWIR_PILLARS: ["Sports", "Brotherhood", "Community", "Deen", "Identity"],
}));

const PRODUCT_ID = "00000000-0000-0000-0000-000000000001";
const context = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
} as unknown as ToolContext;

type ReadResult = { data: unknown; error: unknown };

function queryFor(read: ReadResult) {
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn(async () => read),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(read).then(resolve, reject),
  };
  return query;
}

function configureDb(plans: Record<string, ReadResult[]>) {
  const from = vi.fn((table: string) =>
    queryFor(plans[table]?.shift() ?? { data: null, error: null }),
  );
  const db = { from };
  mocks.supabaseServiceRole.mockReturnValue(db);
  return { db, from };
}

function errorCode(result: unknown) {
  return (result as any).structuredContent?.error?.code;
}

describe("MCP single-product read boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-user" });
    mocks.requireStaff.mockResolvedValue({ ok: true, userId: "admin-user", role: "store_manager" });
  });

  it("does not turn a product-detail read error into not_found", async () => {
    configureDb({ products: [{ data: null, error: { message: "detail unavailable" } }] });

    const result: any = await (adminGetProductDetailTool as any).handler(
      { product_id: PRODUCT_ID },
      context,
    );

    expect(result.isError).toBe(true);
    expect(errorCode(result)).toBe("read_failed");
  });

  it("preserves not_found for a successful product-detail absence", async () => {
    configureDb({ products: [{ data: null, error: null }] });

    const result: any = await (adminGetProductDetailTool as any).handler(
      { product_id: PRODUCT_ID },
      context,
    );

    expect(result.isError).toBe(true);
    expect(errorCode(result)).toBe("not_found");
  });

  it("does not turn a diagnosis product read error into a warning report", async () => {
    configureDb({ products: [{ data: null, error: { message: "diagnosis unavailable" } }] });

    const result: any = await (adminDiagnoseProductTool as any).handler(
      { product_id: PRODUCT_ID },
      context,
    );

    expect(result.isError).toBe(true);
    expect(errorCode(result)).toBe("read_failed");
  });

  it("does not generate a page draft from a failed product read", async () => {
    configureDb({ products: [{ data: null, error: { message: "page source unavailable" } }] });

    const result: any = await (generateProductPageDraftTool as any).handler(
      { product_id: PRODUCT_ID },
      context,
    );

    expect(result.isError).toBe(true);
    expect(errorCode(result)).toBe("read_failed");
  });

  it("does not generate a media plan from a failed product read", async () => {
    configureDb({
      products: [{ data: null, error: { message: "media source unavailable" } }],
      product_images: [{ data: [], error: null }],
    });

    const result: any = await (generateProductMediaPlanTool as any).handler(
      { product_id: PRODUCT_ID, rights: "unknown", mode: "catalog_frame" },
      context,
    );

    expect(result.isError).toBe(true);
    expect(errorCode(result)).toBe("read_failed");
    expect(mocks.buildIlwirStoreMediaPlan).not.toHaveBeenCalled();
  });

  it("does not turn a failed image read into an empty media plan", async () => {
    configureDb({
      products: [
        {
          data: {
            id: PRODUCT_ID,
            title: "Jersey",
            description: "Match jersey",
            metadata: {},
            updated_at: "2026-09-12T00:00:00Z",
          },
          error: null,
        },
      ],
      product_images: [{ data: null, error: { message: "images unavailable" } }],
    });

    const result: any = await (generateProductMediaPlanTool as any).handler(
      { product_id: PRODUCT_ID, rights: "owned", mode: "catalog_frame" },
      context,
    );

    expect(result.isError).toBe(true);
    expect(errorCode(result)).toBe("read_failed");
    expect(mocks.buildIlwirStoreMediaPlan).not.toHaveBeenCalled();
  });
});
