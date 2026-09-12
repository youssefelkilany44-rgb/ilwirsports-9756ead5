import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  requireStaff: vi.fn(),
  guardError: vi.fn((guard: { code: string; error: string }) => ({
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  })),
  guardStaffError: vi.fn((guard: { code: string; error: string }) => ({
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  })),
  errorResult: vi.fn((message: string, code = "tool_error") => ({
    structuredContent: { error: { code, message } },
    isError: true,
  })),
  jsonResult: vi.fn((payload: unknown) => ({ structuredContent: payload })),
  adminFrom: vi.fn(),
  serviceFrom: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: mocks.requireAdmin,
  guardError: mocks.guardError,
  errorResult: mocks.errorResult,
  jsonResult: mocks.jsonResult,
  supabaseServiceRole: vi.fn(() => ({ from: mocks.serviceFrom })),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: mocks.requireStaff,
  guardStaffError: mocks.guardStaffError,
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.adminFrom },
}));

import getProductDraftTool from "@/lib/mcp/tools/get-product-draft";
import listProductAuditEventsTool from "@/lib/mcp/tools/list-product-audit-events";
import listProductDraftsTool from "@/lib/mcp/tools/list-product-drafts";
import restoreProductDraftTool from "@/lib/mcp/tools/restore-product-draft";

const draftId = "00000000-0000-0000-0000-000000000001";
const productId = "00000000-0000-0000-0000-000000000002";
const context = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
} as any;

function queryFor(result: { data?: unknown; error?: unknown }) {
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn(async () => result),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return query;
}

function resultCode(result: unknown) {
  return (result as any).structuredContent?.error?.code;
}

describe("MCP draft and audit read boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-user" });
    mocks.requireStaff.mockResolvedValue({ ok: true, userId: "admin-user", role: "store_manager" });
  });

  it("returns read_failed for a draft lookup error", async () => {
    mocks.adminFrom.mockReturnValue(
      queryFor({ data: null, error: { message: "drafts unavailable" } }),
    );

    const result: any = await (getProductDraftTool as any).handler({ id: draftId }, context);

    expect(resultCode(result)).toBe("read_failed");
  });

  it("preserves not_found for a successful missing draft", async () => {
    mocks.adminFrom.mockReturnValue(queryFor({ data: null, error: null }));

    const result: any = await (getProductDraftTool as any).handler({ id: draftId }, context);

    expect(resultCode(result)).toBe("not_found");
  });

  it("returns read_failed for audit-event and draft-list read errors", async () => {
    mocks.adminFrom
      .mockReturnValueOnce(queryFor({ data: null, error: { message: "audit unavailable" } }))
      .mockReturnValueOnce(queryFor({ data: null, error: { message: "draft list unavailable" } }));

    const auditResult: any = await (listProductAuditEventsTool as any).handler(
      { product_id: productId, limit: 10 },
      context,
    );
    const draftsResult: any = await (listProductDraftsTool as any).handler(
      { product_id: productId },
      context,
    );

    expect(resultCode(auditResult)).toBe("read_failed");
    expect(resultCode(draftsResult)).toBe("read_failed");
  });

  it("returns read_failed for restore source errors and does not insert", async () => {
    const from = vi.fn(() => queryFor({ data: null, error: { message: "source unavailable" } }));
    mocks.serviceFrom.mockImplementation(from);

    const result: any = await (restoreProductDraftTool as any).handler({ id: draftId }, context);

    expect(resultCode(result)).toBe("read_failed");
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("preserves not_found for a successful missing restore source", async () => {
    mocks.serviceFrom.mockReturnValue(queryFor({ data: null, error: null }));

    const result: any = await (restoreProductDraftTool as any).handler({ id: draftId }, context);

    expect(resultCode(result)).toBe("not_found");
  });
});
