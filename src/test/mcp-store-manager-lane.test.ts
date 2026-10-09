import { describe, expect, it, vi, beforeEach } from "vitest";


let currentRole = "store_manager";

vi.mock("@supabase/supabase-js", () => {
  return {
    createClient: vi.fn(() => ({
      rpc: vi.fn().mockImplementation((fn: string, params: { _user_id: string; _role: string }) => {
        return Promise.resolve({ data: params?._role === currentRole, error: null });
      }),
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        range: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: { id: "1" }, error: null }),
        maybeSingle: vi.fn().mockResolvedValue({ data: { id: "1" }, error: null }),
      })),
    })),
  };
});

describe("T018 — Store Manager MCP Lane Authorization", () => {
  const mockStoreManagerCtx = {
    isAuthenticated: () => true,
    getToken: () => "token-store-mgr",
    getUserId: () => "user-store-mgr",
  } as any;

  beforeEach(() => {
    currentRole = "store_manager";
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  });


  it("admits store_manager to the 9 store tools", async () => {
    currentRole = "store_manager";

    const tools = [
      (await import("@/lib/mcp/tools/admin-list-products")).default,
      (await import("@/lib/mcp/tools/admin-get-product-detail")).default,
      (await import("@/lib/mcp/tools/admin-store-overview")).default,
      (await import("@/lib/mcp/tools/admin-diagnose-product")).default,
      (await import("@/lib/mcp/tools/admin-list-notification-campaigns")).default,
      (await import("@/lib/mcp/tools/draft-edit-product-fields")).default,
      (await import("@/lib/mcp/tools/save-product-draft")).default,
      (await import("@/lib/mcp/tools/restore-product-draft")).default,
      (await import("@/lib/mcp/tools/store-publish-product-with-confirmation")).default,
    ];

    expect(tools).toHaveLength(9);

    for (const tool of tools) {
      const dummyInput: any = {
        product_id: "00000000-0000-0000-0000-000000000001",
        id: "00000000-0000-0000-0000-000000000001",
        patch: { title: "New Title" },
        snapshot: { title: "Snapshot Title" },
        dry_run: true,
      };

      const res: any = await (tool as any).handler(dummyInput, mockStoreManagerCtx);
      expect(res?.structuredContent?.error?.code).not.toBe("forbidden");
      expect(res?.structuredContent?.error?.code).not.toBe("unauthenticated");
    }
  });

  it("refuses store_manager from the 5 generic full-database tools", async () => {
    currentRole = "store_manager";

    const genericTools = [
      (await import("@/lib/mcp/tools/admin-select")).default,
      (await import("@/lib/mcp/tools/admin-insert")).default,
      (await import("@/lib/mcp/tools/admin-update")).default,
      (await import("@/lib/mcp/tools/admin-delete")).default,
      (await import("@/lib/mcp/tools/admin-list-tables")).default,
    ];

    expect(genericTools).toHaveLength(5);

    for (const tool of genericTools) {
      const dummyInput: any = {
        table: "products",
        columns: "*",
        filters: [{ column: "id", op: "eq", value: "1" }],
        rows: [{ title: "Item" }],
        patch: { title: "Item" },
        dry_run: true,
      };

      const res: any = await (tool as any).handler(dummyInput, mockStoreManagerCtx);
      expect(res?.isError).toBe(true);
      expect(res?.structuredContent?.error?.code).toBe("forbidden");
    }
  });
});


