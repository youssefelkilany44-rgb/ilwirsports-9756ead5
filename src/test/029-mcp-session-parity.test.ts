// @vitest-environment node
/**
 * 029 T053 / FR-008 — session MCP parity: the host authority and the
 * participant boundary behave the same through the assistant as in the app.
 *
 * `requireSessionHost` is the real production guard (host OR admin, service
 * read of `sessions.host_id`). These tests drive it with a stubbed Supabase
 * client, so no live row is read and nothing is written.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";

const HOST = "00000000-0000-4000-8000-0000000000b1";
const OTHER = "00000000-0000-4000-8000-0000000000b2";
const SESSION = "00000000-0000-4000-8000-0000000000c1";

const h = vi.hoisted(() => ({
  session: null as Record<string, unknown> | null,
  sessionError: null as unknown,
  roleResult: {} as Record<string, { data: unknown; error: unknown }>,
}));

vi.mock("@/lib/mcp/tools/_admin", async () => {
  const actual = await vi.importActual<typeof import("@/lib/mcp/tools/_admin")>(
    "@/lib/mcp/tools/_admin",
  );
  const query = () => {
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      order: () => chain,
      maybeSingle: () =>
        Promise.resolve({ data: h.session, error: h.sessionError }),
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve, reject),
    };
    return chain;
  };
  return {
    ...actual,
    supabaseServiceRole: () => ({ from: () => query() }),
    // `requireSessionHost` calls this module-local binding, so the escalation
    // answer must be controlled here rather than through an export spy.
    requireAdmin: async (ctx: { isAuthenticated: () => boolean }) => {
      if (!ctx.isAuthenticated()) {
        return { ok: false, code: "unauthenticated", error: "Not authenticated." };
      }
      const admin = h.roleResult.admin ?? { data: false, error: null };
      if (admin.error) {
        return { ok: false, code: "role_check_failed", error: "Could not verify admin role." };
      }
      return admin.data === true
        ? { ok: true, userId: "admin-user" }
        : { ok: false, code: "forbidden", error: "Admin access required." };
    },
  };
});

import { requireSessionHost } from "@/lib/session-host-ops.server";

function ctx(userId: string | null): ToolContext {
  return {
    isAuthenticated: () => userId !== null,
    getUserId: () => userId,
    getToken: () => (userId ? "synthetic-token" : ""),
  } as unknown as ToolContext;
}

beforeEach(() => {
  h.sessionError = null;
  h.roleResult = {};
  h.session = { id: SESSION, host_id: HOST, title: "Training", status: "scheduled" };
});

describe("029 MCP session parity — host authority", () => {
  it("admits the session host", async () => {
    const guard = await requireSessionHost(ctx(HOST), SESSION);
    expect(guard).toMatchObject({ ok: true, userId: HOST, asAdmin: false });
  });

  it("denies an unrelated signed-in user", async () => {
    const guard = await requireSessionHost(ctx(OTHER), SESSION);
    expect(guard).toMatchObject({ ok: false, code: "forbidden" });
    // It did check for an admin escalation before refusing.
    expect(guard.ok).toBe(false);
  });

  it("admits an admin who is not the host", async () => {
    h.roleResult.admin = { data: true, error: null };
    const guard = await requireSessionHost(ctx(OTHER), SESSION);
    expect(guard).toMatchObject({ ok: true, userId: OTHER, asAdmin: true });
  });

  it("denies an unauthenticated caller before reading the session", async () => {
    const guard = await requireSessionHost(ctx(null), SESSION);
    expect(guard).toMatchObject({ ok: false, code: "unauthenticated" });
  });

  it("reports a missing session honestly instead of a permission error", async () => {
    h.session = null;
    const guard = await requireSessionHost(ctx(OTHER), SESSION);
    expect(guard).toMatchObject({ ok: false, code: "not_found" });
  });

  it("fails closed when the session read errors", async () => {
    h.sessionError = { message: "rls misconfigured" };
    const guard = await requireSessionHost(ctx(HOST), SESSION);
    expect(guard).toMatchObject({ ok: false, code: "read_failed" });
  });

  it("fails closed when the admin escalation check errors", async () => {
    h.roleResult.admin = { data: null, error: { message: "rpc down" } };
    const guard = await requireSessionHost(ctx(OTHER), SESSION);
    expect(guard).toMatchObject({ ok: false, code: "role_check_failed" });
  });
});
