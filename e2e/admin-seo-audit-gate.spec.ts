/**
 * Unauthenticated users must not see /admin/seo-audit content and the
 * page must remain noindex even if it briefly renders before redirect.
 *
 * The /admin layout (`requireAdminSession`) redirects sessionless visits
 * to /admin/login, and both the leaf and the layout emit
 * <meta name="robots" content="noindex,nofollow">.
 */
import { test, expect } from "@playwright/test";

const BASE = process.env.SEO_SMOKE_BASE_URL ?? "https://ilwirsports.app";

test("anon → /admin/seo-audit is gated + noindex", async ({ page, context }) => {
  // Ensure no session.
  await context.clearCookies();

  const resp = await page.goto(`${BASE}/admin/seo-audit`, { waitUntil: "domcontentloaded" });
  expect(resp, "response").not.toBeNull();

  // Either redirected to login OR rendered the admin shell — in both
  // cases robots must be noindex and the dashboard content must NOT be
  // visible.
  const robots =
    (await page.locator('meta[name="robots"]').first().getAttribute("content")) ?? "";
  expect(robots.toLowerCase(), "robots meta").toContain("noindex");

  const url = page.url();
  const redirected = /\/admin\/login|\/auth|\/login/.test(url);
  const dashboardVisible = await page
    .getByRole("heading", { name: /SEO Audit Trend/i })
    .isVisible()
    .catch(() => false);

  expect(
    redirected || !dashboardVisible,
    `anon must be redirected or not see dashboard (url=${url}, visible=${dashboardVisible})`,
  ).toBe(true);
});
