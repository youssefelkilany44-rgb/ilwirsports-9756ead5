import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}));
vi.mock("@/lib/redirect-trace", () => ({
  traceRedirect: vi.fn(),
  notifyNavigationSuccess: vi.fn(),
}));

import { requireAdminSession } from "@/lib/admin-guard";
import { isRedirect } from "@tanstack/react-router";

/**
 * Regression: an unauthenticated visit to a deep /admin/* path must redirect
 * to /admin/login carrying the original path in `?redirect=...`. Otherwise
 * the login flow forgets where the user came from (e.g. /admin/seo-findings)
 * and the preview can fall into the 11-hop loop-guard.
 */
describe("admin guard preview redirect", () => {
  beforeEach(() => vi.clearAllMocks());

  it("redirects to /admin/login and preserves the original /admin/* path", async () => {
    let caught: unknown;
    try {
      await requireAdminSession("test", "/admin/seo-findings");
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeDefined();
    expect(isRedirect(caught)).toBe(true);
    const r = caught as { to: string; search?: { redirect?: string } };
    expect(r.to).toBe("/admin/login");
    expect(r.search?.redirect).toBe("/admin/seo-findings");
  });

  it("does not set redirect search when source is /admin/login itself (no self-loop)", async () => {
    let caught: unknown;
    try {
      await requireAdminSession("test", "/admin/login");
    } catch (e) {
      caught = e;
    }
    const r = caught as { to: string; search?: { redirect?: string } };
    expect(r.to).toBe("/admin/login");
    expect(r.search?.redirect).toBeUndefined();
  });
});
