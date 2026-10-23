import { describe, expect, it, vi } from "vitest";
import {
  requireStaff,
  guardStaffError,
  STAFF_ROLES,
  STORE_ROLES,
  COMPETITION_ROLES,
} from "@/lib/mcp/tools/_staff";
import * as adminModule from "@/lib/mcp/tools/_admin";

describe("MCP Staff Guard (_staff.ts)", () => {
  it("exports canonical staff role constants", () => {
    expect(STAFF_ROLES).toEqual([
      "admin",
      "super_admin",
      "moderator",
      "store_manager",
      "tournament_manager",
    ]);
    expect(STORE_ROLES).toEqual(["admin", "super_admin", "store_manager"]);
    expect(COMPETITION_ROLES).toEqual(["admin", "super_admin", "tournament_manager"]);
  });

  it("returns unauthenticated code when context is not authenticated", async () => {
    const ctx = {
      isAuthenticated: () => false,
      getToken: () => "",
      getUserId: () => null,
    } as any;

    const res = await requireStaff(ctx, STORE_ROLES);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("unauthenticated");
      expect(res.error).toContain("Not authenticated");
      const err = guardStaffError(res);
      expect(err.isError).toBe(true);
      expect(err.structuredContent.error.code).toBe("unauthenticated");
    }
  });

  it("returns forbidden code when caller has none of the requested roles", async () => {
    const mockRpc = vi.fn().mockResolvedValue({ data: false, error: null });
    vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({ rpc: mockRpc } as any);

    const ctx = {
      isAuthenticated: () => true,
      getToken: () => "token-1",
      getUserId: () => "user-regular",
    } as any;

    const res = await requireStaff(ctx, ["store_manager", "admin"]);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("forbidden");
      expect(res.error).toContain("Staff access required");
    }
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });

  it("returns ok:true with the matched role when caller holds an authorized role", async () => {
    const mockRpc = vi.fn().mockImplementation((fn: string, params: { _user_id: string; _role: string }) => {
      if (params._role === "store_manager") {
        return Promise.resolve({ data: true, error: null });
      }
      return Promise.resolve({ data: false, error: null });
    });
    vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({ rpc: mockRpc } as any);

    const ctx = {
      isAuthenticated: () => true,
      getToken: () => "token-2",
      getUserId: () => "user-store-mgr",
    } as any;

    const res = await requireStaff(ctx, STORE_ROLES);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.userId).toBe("user-store-mgr");
      expect(res.role).toBe("store_manager");
    }
  });

  it("fails closed with role_check_failed when RPC errors", async () => {
    const mockRpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "database connection timeout" },
    });
    vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({ rpc: mockRpc } as any);

    const ctx = {
      isAuthenticated: () => true,
      getToken: () => "token-3",
      getUserId: () => "user-any",
    } as any;

    const res = await requireStaff(ctx, STORE_ROLES);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("role_check_failed");
      expect(res.error).toContain("Could not verify staff role");
      expect(res.error).not.toContain("database connection timeout");
    }
  });

  it("T020 — formatting a refused guard returns isError:true and structuredContent error code", () => {
    const unauthGuard = {
      ok: false as const,
      code: "unauthenticated" as const,
      error: "Not authenticated",
    };
    const errRes1 = guardStaffError(unauthGuard);
    expect(errRes1.isError).toBe(true);
    expect(errRes1.structuredContent.error.code).toBe("unauthenticated");
    expect(errRes1.structuredContent.error.message).toBe("Not authenticated");

    const forbiddenGuard = {
      ok: false as const,
      code: "forbidden" as const,
      error: "Staff access required",
    };
    const errRes2 = guardStaffError(forbiddenGuard);
    expect(errRes2.isError).toBe(true);
    expect(errRes2.structuredContent.error.code).toBe("forbidden");
    expect(errRes2.structuredContent.error.message).toBe("Staff access required");
  });
});

