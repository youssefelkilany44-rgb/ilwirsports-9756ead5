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

  async function captureRedirect(path: string) {
    try {
      await requireAdminSession("test", path);
    } catch (e) {
      const opts = (e as any)?.options ?? e;
      return { isRedirect: isRedirect(e), to: opts?.to, search: opts?.search };
    }
    return null;
  }

  it("redirects to /admin/login and preserves the original /admin/* path", async () => {
    const r = await captureRedirect("/admin/seo-findings");
    expect(r?.isRedirect).toBe(true);
    expect(r?.to).toBe("/admin/login");
    expect(r?.search?.redirect).toBe("/admin/seo-findings");
  });

  it("does not set redirect search when source is /admin/login itself", async () => {
    const r = await captureRedirect("/admin/login");
    expect(r?.to).toBe("/admin/login");
    expect(r?.search?.redirect).toBeUndefined();
  });
});

