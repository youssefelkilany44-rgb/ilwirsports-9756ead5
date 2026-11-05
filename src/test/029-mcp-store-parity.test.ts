// @vitest-environment node
/**
 * 029 T051 / T052 / FR-008, FR-009 — store parity: an operation works for its
 * permitted role, fails for a denied role, and never invents a capability.
 *
 * These exercise the REAL staff guard (`requireStaff`) with a stubbed Supabase
 * client, so the authorization decision is the production one. No product is
 * ever created, published or charged; there are no live writes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";

const h = vi.hoisted(() => ({
  roleResult: {} as Record<string, { data: unknown; error: unknown }>,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
}));

vi.mock("@/lib/mcp/tools/_admin", async () => {
  const actual = await vi.importActual<typeof import("@/lib/mcp/tools/_admin")>(
    "@/lib/mcp/tools/_admin",
  );
  return {
    ...actual,
    supabaseForUser: () => ({
      rpc: (fn: string, args: Record<string, unknown>) => {
        h.rpcCalls.push({ fn, args });
        const role = String(args._role ?? "");
        return Promise.resolve(h.roleResult[role] ?? { data: false, error: null });
      },
    }),
  };
});

import { requireStaff, STORE_ROLES, STAFF_ROLES } from "@/lib/mcp/tools/_staff";

const USER = "00000000-0000-4000-8000-0000000000a1";

function ctx(authenticated: boolean): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => (authenticated ? USER : null),
    getToken: () => (authenticated ? "synthetic-token" : ""),
  } as unknown as ToolContext;
}

beforeEach(() => {
  h.roleResult = {};
  h.rpcCalls = [];
});

describe("029 MCP store parity — staff authorization", () => {
  it("denies an unauthenticated caller before any role lookup", async () => {
    const guard = await requireStaff(ctx(false), STORE_ROLES);
    expect(guard).toEqual({
      ok: false,
      code: "unauthenticated",
      error: expect.stringContaining("Not authenticated"),
    });
    // No RPC may be attempted for an anonymous caller.
    expect(h.rpcCalls).toEqual([]);
  });

  it("allows a store manager and reports the matching role", async () => {
    h.roleResult.store_manager = { data: true, error: null };
    const guard = await requireStaff(ctx(true), STORE_ROLES);
    expect(guard).toEqual({ ok: true, userId: USER, role: "store_manager" });
  });

  it("allows an admin", async () => {
    h.roleResult.admin = { data: true, error: null };
    expect(await requireStaff(ctx(true), STORE_ROLES)).toEqual({
      ok: true,
      userId: USER,
      role: "admin",
    });
  });

  it("denies a signed-in non-staff user", async () => {
    // Every role answers false.
    const guard = await requireStaff(ctx(true), STORE_ROLES);
    expect(guard).toMatchObject({ ok: false, code: "forbidden" });
    // It checked each permitted role, and only those.
    expect(h.rpcCalls.map((c) => c.args._role)).toEqual([...STORE_ROLES]);
  });

  it("fails closed when the role check itself errors", async () => {
    h.roleResult.admin = { data: null, error: { message: "rls misconfigured" } };
    const guard = await requireStaff(ctx(true), STORE_ROLES);
    expect(guard).toMatchObject({ ok: false, code: "role_check_failed" });
  });

  it("does not treat a tournament manager as store staff", async () => {
    // Present in the broader staff set, absent from STORE_ROLES.
    expect(STAFF_ROLES).toContain("tournament_manager");
    expect(STORE_ROLES).not.toContain("tournament_manager");
    h.roleResult.tournament_manager = { data: true, error: null };
    const guard = await requireStaff(ctx(true), STORE_ROLES);
    expect(guard).toMatchObject({ ok: false, code: "forbidden" });
    expect(h.rpcCalls.some((c) => c.args._role === "tournament_manager")).toBe(false);
  });
});
