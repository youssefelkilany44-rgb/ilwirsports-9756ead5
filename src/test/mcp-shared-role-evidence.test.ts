import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdmin } from "@/lib/mcp/tools/_admin";
import { requireStaff, STORE_ROLES } from "@/lib/mcp/tools/_staff";
const h = vi.hoisted(() => ({ create: vi.fn(), rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: h.create }));
const user = "11111111-1111-4111-8111-111111111111";
const mockContext = (
  overrides: Partial<Record<"isAuthenticated" | "getUserId" | "getToken", () => unknown>> = {},
) =>
  ({
    isAuthenticated: () => true,
    getUserId: () => user,
    getToken: () => "fixture-token",
    ...overrides,
  }) as Parameters<typeof requireAdmin>[0];
const ctx = mockContext();
beforeEach(() => {
  vi.resetAllMocks();
  h.create.mockReturnValue({ rpc: h.rpc });
  h.rpc.mockResolvedValue({ data: false, error: null });
});
describe("MCP shared role evidence at the deployed guard boundary", () => {
  it.each([null, undefined, "false", "true", 1, {}, []])(
    "rejects malformed role result %j in both guards",
    async (data) => {
      h.rpc.mockResolvedValue({ data, error: null });
      expect(await requireAdmin(ctx)).toMatchObject({ ok: false, code: "role_check_failed" });
      expect(await requireStaff(ctx, STORE_ROLES)).toMatchObject({
        ok: false,
        code: "role_check_failed",
      });
      expect(h.rpc).toHaveBeenCalledTimes(2);
    },
  );
  it("accepts an explicit admin result and stops role reads", async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    expect(await requireAdmin(ctx)).toEqual({ ok: true, userId: user });
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });
  it("checks super admin only after an explicit false admin result", async () => {
    h.rpc
      .mockResolvedValueOnce({ data: false, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    expect(await requireAdmin(ctx)).toEqual({ ok: true, userId: user });
    expect(h.rpc.mock.calls).toEqual([
      ["has_role", { _user_id: user, _role: "admin" }],
      ["has_role", { _user_id: user, _role: "super_admin" }],
    ]);
    h.rpc
      .mockResolvedValueOnce({ data: false, error: null })
      .mockResolvedValueOnce({ data: "false", error: null });
    expect(await requireAdmin(ctx)).toMatchObject({ ok: false, code: "role_check_failed" });
  });
  it("preserves the requested staff-role policy and exact boolean evidence", async () => {
    h.rpc
      .mockResolvedValueOnce({ data: false, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    expect(await requireStaff(ctx, ["admin", "finance"])).toEqual({
      ok: true,
      userId: user,
      role: "finance",
    });
    expect(h.rpc.mock.calls).toEqual([
      ["has_role", { _user_id: user, _role: "admin" }],
      ["has_role", { _user_id: user, _role: "finance" }],
    ]);
  });
  it("denies a valid identity whose roles are explicitly false", async () => {
    expect(await requireAdmin(ctx)).toMatchObject({ ok: false, code: "forbidden" });
    expect(await requireStaff(ctx, STORE_ROLES)).toMatchObject({ ok: false, code: "forbidden" });
  });
  it("denies unauthenticated, missing actor and missing token without a backend call", async () => {
    for (const bad of [
      mockContext({ isAuthenticated: () => false }),
      mockContext({ getUserId: () => null }),
      mockContext({ getUserId: () => " " }),
      mockContext({ getToken: () => "" }),
    ]) {
      expect(await requireAdmin(bad)).toMatchObject({ ok: false, code: "unauthenticated" });
      expect(await requireStaff(bad)).toMatchObject({ ok: false, code: "unauthenticated" });
    }
    expect(h.create).not.toHaveBeenCalled();
  });
  it("rejects role evidence accompanied by an RPC error", async () => {
    h.rpc.mockResolvedValue({ data: true, error: { message: "PRIVATE_DATABASE" } });
    for (const guard of [requireAdmin, requireStaff]) {
      const result = await guard(ctx);
      expect(result).toMatchObject({ ok: false, code: "role_check_failed" });
      expect(JSON.stringify(result)).not.toContain("PRIVATE_DATABASE");
    }
  });
  it("classifies thrown backend failures without returning private details", async () => {
    h.rpc.mockRejectedValue(new Error("PRIVATE_RPC"));
    for (const guard of [requireAdmin, requireStaff]) {
      const result = await guard(ctx);
      expect(result).toMatchObject({ ok: false, code: "role_check_failed" });
      expect(JSON.stringify(result)).not.toContain("PRIVATE_RPC");
    }
    h.create.mockImplementation(() => {
      throw new Error("PRIVATE_CLIENT");
    });
    for (const guard of [requireAdmin, requireStaff]) {
      const result = await guard(ctx);
      expect(result).toMatchObject({ ok: false, code: "role_check_failed" });
      expect(JSON.stringify(result)).not.toContain("PRIVATE_CLIENT");
    }
  });
});
