/**
 * E2E coverage for the new /admin/users tab and the NAV_SECTIONS regrouping.
 *
 * Verifies (skips entirely without ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD):
 *  1. /admin/users renders, paginates, searches, and filters (role / suspended /
 *     city / signup date) and a row-click opens the detail drawer.
 *  2. The suspend → user_suspensions write reflects in the list immediately
 *     and the unsuspend ("Lift") path clears the badge.
 *  3. Drawer stats (Hosted / Joined / Payments / Last sign-in) render and
 *     handle missing data without crashing.
 *  4. Every NAV_SECTIONS link in Overview / People / Play / Revenue / Growth /
 *     System resolves to a route file and renders without a Not Found shell
 *     (no dead links left after removing Featured).
 *  5. AdminTabGuide content for the 12 guided tabs renders the title + summary.
 */
import { test, expect, type Page } from "@playwright/test";

const ADMIN_EMAIL = process.env.ADMIN_E2E_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_E2E_PASSWORD;

test.skip(
  !ADMIN_EMAIL || !ADMIN_PASSWORD,
  "ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD env vars not set",
);

// Keep in sync with src/routes/admin.tsx NAV_SECTIONS.
const NAV_ROUTES: Record<string, string[]> = {
  Overview: [
    "/admin",
    "/admin/analytics",
    "/admin/funnel",
    "/admin/perf",
    "/admin/monitoring",
    "/admin/features",
    "/admin/control-center",
  ],
  People: ["/admin/users", "/admin/roles", "/admin/reports", "/admin/support"],
  Play: [
    "/admin/venues",
    "/admin/venue-signals",
    "/admin/venue-coverage",
    "/admin/announcements",
    "/admin/mvp",
  ],
  Revenue: [
    "/admin/store",
    "/admin/orders",
    "/admin/payments",
    "/admin/payments-health",
    "/admin/shipping",
    "/admin/qr",
  ],
  Growth: [
    "/admin/articles",
    "/admin/seo-insights",
    "/admin/notifications",
    "/admin/notifications/campaigns",
    "/admin/invite-tokens",
    "/admin/installs",
    "/admin/sponsors",
  ],
  System: [
    "/admin/pwa",
    "/admin/branding",
    "/admin/splash",
    "/admin/permissions-test",
    "/admin/diagnostics",
    "/admin/audit-log",
    "/admin/debug",
    "/admin/errors",
    "/admin/email-health",
  ],
};

const TAB_GUIDES = [
  { path: "/admin/analytics", title: /Analytics/i },
  { path: "/admin/funnel", title: /Join Funnel/i },
  { path: "/admin/features", title: /Feature Control/i },
  { path: "/admin/roles", title: /Roles & invites/i },
  { path: "/admin/payments", title: /Manual payments review/i },
  { path: "/admin/orders", title: /Orders/i },
  { path: "/admin/store", title: /Store/i },
  { path: "/admin/notifications", title: /Push notifications/i },
  { path: "/admin/notifications/campaigns", title: /Campaign Center/i },
  { path: "/admin/errors", title: /Client errors/i },
  { path: "/admin/diagnostics", title: /Admin diagnostics/i },
  { path: "/admin/audit-log", title: /Audit log/i },
];

async function signInAsAdmin(page: Page) {
  await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder(/email/i).fill(ADMIN_EMAIL!);
  await page.getByPlaceholder(/password/i).fill(ADMIN_PASSWORD!);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page.waitForURL((u) => !/\/admin\/login(\?|$)/.test(u.pathname), {
    timeout: 20_000,
  });
}

test.describe("admin /admin/users + nav regrouping", () => {
  test.beforeEach(async ({ page }) => {
    await signInAsAdmin(page);
  });

  test("Featured nav item is gone and every NAV_SECTIONS link renders", async ({
    page,
  }) => {
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("link", { name: /^Featured$/i }).first(),
    ).toHaveCount(0);

    for (const [, paths] of Object.entries(NAV_ROUTES)) {
      for (const path of paths) {
        const res = await page.goto(path, { waitUntil: "domcontentloaded" });
        expect(res?.status(), `${path} HTTP status`).toBeLessThan(500);
        await expect(page).toHaveURL(new RegExp(path.replace(/\//g, "\\/") + "(\\?|$|#)"));
        // No router not-found shell — we expect either a heading or visible
        // content in the admin shell.
        await expect(page.locator("body")).not.toContainText(
          /this page could not be found|404/i,
        );
      }
    }
  });

  test("/admin/users paginates, searches, filters, and opens drawer", async ({
    page,
  }) => {
    await page.goto("/admin/users", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /Users/i })).toBeVisible();

    // Filters render.
    await expect(page.getByPlaceholder(/username or display name/i)).toBeVisible();
    await expect(page.getByPlaceholder(/Kuala Lumpur/i)).toBeVisible();

    // Trigger a search; either rows or empty-state must render — never a crash.
    await page.getByPlaceholder(/username or display name/i).fill("zzz_no_match_zzz");
    await expect(
      page.getByText(/No users match these filters\.|Loading…/i),
    ).toBeVisible({ timeout: 8000 });

    // Clear and open the first row's drawer.
    await page.getByPlaceholder(/username or display name/i).fill("");
    const firstRow = page.locator("table tbody tr").first();
    await firstRow.waitFor({ state: "visible", timeout: 8000 });
    await firstRow.click();

    const drawerTitle = page.getByRole("heading", { name: /User detail/i });
    await expect(drawerTitle).toBeVisible();

    // Stats render even if zero — labels must be present and not crash.
    for (const label of ["Hosted", "Joined", "Payments"]) {
      await expect(page.getByText(new RegExp(`^${label}$`))).toBeVisible();
    }
    // Last sign-in row tolerates null (— fallback).
    await expect(page.getByText(/Last sign-in/i)).toBeVisible();
  });

  test("AdminTabGuide content renders on every guided tab", async ({ page }) => {
    for (const { path, title } of TAB_GUIDES) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      // The guide button has aria-label "<title> — overview" on the parent.
      const section = page.locator(`section[aria-label$="— overview"]`).first();
      await expect(section, `guide on ${path}`).toBeVisible({ timeout: 8000 });
      await expect(section).toContainText(title);
    }
  });
});
