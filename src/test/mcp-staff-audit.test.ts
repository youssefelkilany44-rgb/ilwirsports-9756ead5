import { describe, expect, it, vi } from "vitest";
import * as adminModule from "@/lib/mcp/tools/_admin";
import draftEditProductFields from "@/lib/mcp/tools/draft-edit-product-fields";

describe("T023 / US5 — Staff Operator Audit Attribution", () => {
  const staffUserId = "user-store-mgr-123";
  const mockStaffCtx = {
    isAuthenticated: () => true,
    getToken: () => "token-mgr",
    getUserId: () => staffUserId,
  } as any;

  function mockStaffRole() {
    const rpcMock = vi.fn().mockImplementation((fn: string, params: { _user_id: string; _role: string }) => {
      if (params._role === "store_manager") {
        return Promise.resolve({ data: true, error: null });
      }
      return Promise.resolve({ data: false, error: null });
    });
    vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({ rpc: rpcMock } as any);
  }

  it("produces one audit row naming the staff actor on successful write", async () => {
    mockStaffRole();

    const auditInsertMock = vi.fn().mockResolvedValue({ error: null });
    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === "products") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "00000000-0000-0000-0000-000000000001", title: "Jersey" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "product_ai_drafts") {
          return {
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: "draft-999", created_at: "2026-09-02T00:00:00Z" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "store_audit_log") {
          return {
            insert: auditInsertMock,
          };
        }
        return { select: vi.fn() };
      }),
    };
    vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as any);

    const res: any = await (draftEditProductFields as any).handler(
      {
        product_id: "00000000-0000-0000-0000-000000000001",
        patch: { title: "Updated Jersey" },
        note: "Staff update",
        dry_run: false,
      },
      mockStaffCtx,
    );

    expect(res.isError).toBeFalsy();
    expect(auditInsertMock).toHaveBeenCalledTimes(1);
    expect(auditInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: staffUserId,
        action: "draft_edit_fields",
        entity: "products",
      }),
    );
  });

  it("does not report success when audit write fails", async () => {
    mockStaffRole();

    const auditInsertMock = vi.fn().mockResolvedValue({ error: { message: "audit database error" } });
    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === "products") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "00000000-0000-0000-0000-000000000001", title: "Jersey" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "product_ai_drafts") {
          return {
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: "draft-999", created_at: "2026-09-02T00:00:00Z" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "store_audit_log") {
          return {
            insert: auditInsertMock,
          };
        }
        return { select: vi.fn() };
      }),
    };
    vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as any);

    const res: any = await (draftEditProductFields as any).handler(
      {
        product_id: "00000000-0000-0000-0000-000000000001",
        patch: { title: "Updated Jersey" },
        dry_run: false,
      },
      mockStaffCtx,
    );

    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("audit_failed");
  });
});

