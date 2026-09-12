import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireStaff: vi.fn(),
  guardStaffError: vi.fn(),
  errorResult: vi.fn((message: string, code = "tool_error") => ({
    structuredContent: { error: { code, message } },
    isError: true,
  })),
  jsonResult: vi.fn((payload: unknown) => ({ structuredContent: payload })),
  validateProductCatalogTruth: vi.fn(),
  logAdminMutation: vi.fn(),
  db: null as any,
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: vi.fn(),
  guardError: vi.fn(),
  errorResult: mocks.errorResult,
  jsonResult: mocks.jsonResult,
  supabaseServiceRole: vi.fn(() => mocks.db),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: mocks.requireStaff,
  guardStaffError: mocks.guardStaffError,
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));

vi.mock("@/lib/store-product-truth", () => ({
  validateProductCatalogTruth: mocks.validateProductCatalogTruth,
}));

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({
  logAdminMutation: mocks.logAdminMutation,
}));

import publishProductTool from "@/lib/mcp/tools/publish-product-with-confirmation";
import saveProductDraftTool from "@/lib/mcp/tools/save-product-draft";

const productId = "00000000-0000-0000-0000-000000000001";
const context = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
} as any;

const product = {
  id: productId,
  title: "Jersey",
  slug: "jersey",
  description: "Match jersey",
  price_cents: 4000,
  currency: "MYR",
  is_active: false,
  status: "draft",
  archived_at: null,
  draft_of: null,
  video_poster_url: null,
  metadata: {},
  product_images: [{ id: "image-1", url: "https://cdn.example/jersey.webp" }],
  product_variants: [{ id: "variant-1", size: "M", color: "Black", stock: 2, price_cents: 4000 }],
};

function queryFor(plan: {
  maybeSingle?: { data: unknown; error: unknown };
  single?: { data: unknown; error: unknown };
  await?: { data?: unknown; error: unknown };
}) {
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    update: vi.fn(() => query),
    insert: vi.fn(() => query),
    delete: vi.fn(() => query),
    order: vi.fn(() => query),
    range: vi.fn(() => query),
    maybeSingle: vi.fn(async () => plan.maybeSingle ?? { data: null, error: null }),
    single: vi.fn(async () => plan.single ?? { data: null, error: null }),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(plan.await ?? { data: null, error: null }).then(resolve, reject),
  };
  return query;
}

function resultCode(result: unknown) {
  return (result as any).structuredContent?.error?.code;
}

function configurePublishDb(rollback: { data: unknown; error: unknown }) {
  const productReads = [
    queryFor({ maybeSingle: { data: product, error: null } }),
    queryFor({
      single: {
        data: {
          id: productId,
          title: "Jersey",
          slug: "jersey",
          is_active: true,
          status: "published",
        },
        error: null,
      },
    }),
    queryFor({ maybeSingle: rollback }),
  ];
  const from = vi.fn((table: string) => {
    if (table === "products") return productReads.shift();
    if (table === "store_audit_log") {
      return queryFor({ await: { error: { message: "audit unavailable" } } });
    }
    throw new Error(`Unexpected table ${table}`);
  });
  mocks.db = { from };
}

describe("MCP Store integrity boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireStaff.mockResolvedValue({ ok: true, userId: "admin-user", role: "store_manager" });
    mocks.validateProductCatalogTruth.mockReturnValue({ ok: true, errors: [] });
    mocks.logAdminMutation.mockResolvedValue(undefined);
  });

  it("returns audit_failed only after a verified publish rollback", async () => {
    configurePublishDb({
      data: { id: productId, is_active: false, status: "draft" },
      error: null,
    });

    const result: any = await (publishProductTool as any).handler(
      { product_id: productId, confirm: true, trace_id: null },
      context,
    );

    expect(resultCode(result)).toBe("audit_failed");
  });

  it("returns rollback_failed when publish rollback cannot be verified", async () => {
    configurePublishDb({ data: null, error: { message: "rollback unavailable" } });

    const result: any = await (publishProductTool as any).handler(
      { product_id: productId, confirm: true, trace_id: null },
      context,
    );

    expect(resultCode(result)).toBe("rollback_failed");
  });

  it("does not report a saved draft when retention cleanup cannot be read", async () => {
    const from = vi.fn((table: string) => {
      if (table === "product_ai_drafts") {
        return queryFor({
          single: { data: { id: "draft-1", created_at: "2026-09-12T00:00:00Z" }, error: null },
          await: { data: null, error: { message: "retention unavailable" } },
        });
      }
      throw new Error(`Unexpected table ${table}`);
    });
    mocks.db = { from };

    const result: any = await (saveProductDraftTool as any).handler(
      { product_id: productId, snapshot: { title: "Jersey" }, note: "draft" },
      context,
    );

    expect(resultCode(result)).toBe("retention_failed");
  });

  it("returns rollback_failed when an audit failure deletes zero draft rows", async () => {
    mocks.logAdminMutation.mockRejectedValueOnce(new Error("audit unavailable"));
    const from = vi.fn((table: string) => {
      if (table !== "product_ai_drafts") throw new Error(`Unexpected table ${table}`);
      if (from.mock.calls.length === 1) {
        return queryFor({
          single: { data: { id: "draft-1", created_at: "2026-09-12T00:00:00Z" }, error: null },
        });
      }
      return queryFor({ maybeSingle: { data: null, error: null } });
    });
    mocks.db = { from };

    const result: any = await (saveProductDraftTool as any).handler(
      { product_id: productId, snapshot: { title: "Jersey" }, note: "draft" },
      context,
    );

    expect(resultCode(result)).toBe("rollback_failed");
  });
});
