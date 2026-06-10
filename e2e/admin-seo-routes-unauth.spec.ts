/**
 * Negative-access guard: an unauthenticated visitor must never reach
 * Article Clusters or SEO & Content admin tools — they are gated by the
 * /admin pathless layout, which redirects to /admin/login when no
 * session is present.
 *
 * This is the runtime counterpart to the static guard in
 * src/test/admin-routes-guarded.test.ts.
 */
import { test, expect } from "@playwright/test";

const ADMIN_SEO_ROUTES = [
  "/admin/article-clusters",
  "/admin/articles",
  "/admin/entity-backfill",
  "/admin/seo-insights",
  "/admin/seo-findings",
  "/admin/seo-audit",
  "/admin/seo-scan",
  "/admin/seo-hub-qa",
  "/admin/seo-dispatch",
];

test.describe("admin SEO routes reject unauthenticated visitors", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
    await context.addInitScript(() => {
      try {
        window.localStorage.clear();
        window.sessionStorage.clear();
      } catch {}
    });
  });

  for (const path of ADMIN_SEO_ROUTES) {
    test(`${path} redirects anonymous user to /admin/login`, async ({ page }) => {
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      // Either an HTTP redirect or client-side guard — either way, the final
      // URL must NOT be the protected admin tool.
      expect(response?.status() ?? 200).toBeLessThan(500);
      await page.waitForURL((url) => !url.pathname.startsWith(path), {
        timeout: 10_000,
      });
      const finalUrl = new URL(page.url());
      expect(finalUrl.pathname).not.toBe(path);
      // Should land on the admin login screen (or the generic /auth fallback).
      expect(finalUrl.pathname).toMatch(/^\/(admin\/login|auth|login)/);
    });
  }
});
