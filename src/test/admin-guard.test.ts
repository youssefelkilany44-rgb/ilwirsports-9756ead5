/**
 * Unit tests for the shared admin guard `requireAdminSession`.
 *
 * Verifies the guard:
 *   - Redirects to /admin/login (never /login) when no session exists.
 *   - Behaves identically in SSR (no window) and client contexts.
 *   - Is a no-op when a session is present (so route transitions pass through).
 *   - Records a structured audit entry when DEBUG_AUTH_REDIRECTS is on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---- mocks -------------------------------------------------------------

const getSessionMock = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: () => getSessionMock() } },
}));

// We grab the thrown redirect via the real `isRedirect` from the router.
import { isRedirect } from "@tanstack/react-router";

// ---- helpers -----------------------------------------------------------

async function callGuard(pathname = "/admin/foo") {
  const { requireAdminSession } = await import("@/lib/admin-guard");
  try {
    await requireAdminSession("test.guard", pathname);
    return { redirected: false as const };
  } catch (e: any) {
    if (isRedirect(e)) {
      const to = (e as any).options?.to ?? (e as any).to;
      return { redirected: true as const, to: to as string };
    }
    throw e;
  }
}

beforeEach(async () => {
  getSessionMock.mockReset();
  process.env.DEBUG_AUTH_REDIRECTS = "1";
  // happy-dom defines `window`, so the tracer takes the client branch;
  // flip both flags so SSR and client test paths both record entries.
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem("debugAuthRedirects", "1");
    } catch {
      /* noop */
    }
  }
  const { __resetRedirectAuditLogForTests } = await import(
    "@/lib/redirect-trace"
  );
  __resetRedirectAuditLogForTests();
});

afterEach(() => {
  delete process.env.DEBUG_AUTH_REDIRECTS;
});

// ---- tests -------------------------------------------------------------

describe("requireAdminSession", () => {
  it("redirects to /admin/login (never /login) when no session", async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });
    const r = await callGuard("/admin/support");
    expect(r.redirected).toBe(true);
    expect(r.to).toBe("/admin/login");
    expect(r.to).not.toMatch(/^\/login(\/|$)/);
  });

  it("passes through when a session is present", async () => {
    getSessionMock.mockResolvedValue({
      data: { session: { user: { id: "u1" } } },
    });
    const r = await callGuard("/admin/support");
    expect(r.redirected).toBe(false);
  });

  it("behaves the same in SSR (no window) and client contexts", async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });
    const realWindow = (globalThis as any).window;

    // Simulate SSR.
    delete (globalThis as any).window;
    const ssr = await callGuard("/admin");
    expect(ssr.redirected).toBe(true);
    expect(ssr.to).toBe("/admin/login");

    // Restore client context.
    (globalThis as any).window = realWindow ?? {
      location: { pathname: "/admin" },
      localStorage: { getItem: () => null, setItem: () => {} },
    };
    const client = await callGuard("/admin");
    expect(client.redirected).toBe(true);
    expect(client.to).toBe("/admin/login");
  });

  it("records a structured audit entry when DEBUG_AUTH_REDIRECTS is on", async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });
    await callGuard("/admin/diagnostics");
    const { getRedirectAuditLog } = await import("@/lib/redirect-trace");
    const log = getRedirectAuditLog();
    expect(log.length).toBeGreaterThanOrEqual(1);
    const last = log[log.length - 1];
    expect(last.source).toBe("test.guard");
    expect(last.target).toBe("/admin/login");
    expect(last.ctx?.reason).toBe("no-session");
    expect(typeof last.ts).toBe("string");
    expect(() => new Date(last.ts).toISOString()).not.toThrow();
  });

  it("emits one audit entry per route transition (no de-dup masking regressions)", async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });
    await callGuard("/admin");
    await callGuard("/admin/support");
    await callGuard("/admin/payments");
    const { getRedirectAuditLog } = await import("@/lib/redirect-trace");
    const log = getRedirectAuditLog();
    expect(log.length).toBe(3);
    expect(log.map((e) => e.ctx?.pathname)).toEqual([
      "/admin",
      "/admin/support",
      "/admin/payments",
    ]);
    // All targets must be the admin login, none the user-facing /login.
    for (const e of log) {
      expect(e.target).toBe("/admin/login");
      expect(e.target).not.toMatch(/^\/login(\/|$)/);
    }
  });
});
