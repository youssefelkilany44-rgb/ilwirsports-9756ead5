/**
 * E2E: admin re-authentication flow + ActivityTimeline render.
 *
 * Scenarios:
 *  1. Sign out → visit /admin → expect redirect to /admin/login.
 *  2. (Optional, requires ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD) Sign in
 *     through the admin login form → expect to land on /admin → expect the
 *     ActivityTimeline to render its list, loading skeleton, or empty
 *     state — never a blank screen.
 *
 * The second scenario is skipped when admin credentials are not provided,
 * so the spec is safe to run on every PR without leaking secrets.
 *
 * Run locally:
 *   PLAYWRIGHT_BASE_URL=http://localhost:8080 \
 *   ADMIN_E2E_EMAIL=... ADMIN_E2E_PASSWORD=... \
 *   bunx playwright test e2e/admin-reauth-activity-timeline.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";

const ADMIN_EMAIL = process.env.ADMIN_E2E_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_E2E_PASSWORD;

/** Clear any stored Supabase session so the page boots as signed-out. */
async function hardSignOut(page: Page) {
  await page.addInitScript(() => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && (k.startsWith("sb-") || k.includes("supabase"))) {
          localStorage.removeItem(k);
        }
      }
      sessionStorage.clear();
    } catch {
      // ignore — localStorage may not be available on about:blank
    }
  });
}

test.describe("Admin re-authentication and ActivityTimeline", () => {
  test("signed-out visit to /admin redirects to /admin/login", async ({ page }) => {
    await hardSignOut(page);

    await page.goto("/admin", { waitUntil: "domcontentloaded" });

    // Either the layout guard (admin.tsx beforeLoad) or a generic auth gate
    // redirects unauthenticated users. Accept any login URL.
    await page.waitForURL(/\/(admin\/)?login(\?|$)/, { timeout: 10_000 });
    expect(page.url()).toMatch(/\/(admin\/)?login/);

    // The admin login form must actually be visible — no blank screen.
    await expect(
      page.getByPlaceholder(/email/i).first(),
    ).toBeVisible({ timeout: 8_000 });
  });

  test("re-authenticate then ActivityTimeline renders without a blank screen", async ({
    page,
  }) => {
    test.skip(
      !ADMIN_EMAIL || !ADMIN_PASSWORD,
      "Set ADMIN_E2E_EMAIL and ADMIN_E2E_PASSWORD to run the re-auth path",
    );

    await hardSignOut(page);

    // 1. Start signed out — should land on /admin/login.
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/(admin\/)?login/, { timeout: 10_000 });

    // If we got bounced to the generic /login (not /admin/login), navigate
    // there explicitly so we use the admin sign-in form.
    if (!/\/admin\/login/.test(page.url())) {
      await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    }

    // 2. Fill in the admin sign-in form and submit.
    await page.getByPlaceholder(/email/i).first().fill(ADMIN_EMAIL!);
    await page.getByPlaceholder(/password/i).first().fill(ADMIN_PASSWORD!);

    // The submit button label is "Sign in" / "Continue" depending on state.
    await page
      .getByRole("button", { name: /sign in|continue|enter/i })
      .first()
      .click();

    // 3. Wait for the redirect into the admin dashboard.
    await page.waitForURL(/\/admin(\/|$)(?!login)/, { timeout: 20_000 });
    expect(page.url()).toMatch(/\/admin(\/|$)/);
    expect(page.url()).not.toMatch(/\/admin\/login/);

    // 4. ActivityTimeline must render *some* state — list, loading
    //    skeleton, empty placeholder, or the error-boundary fallback —
    //    never a blank screen.
    const candidates = page.locator(
      [
        '[data-testid="activity-timeline-list"]',
        '[data-testid="activity-timeline-empty"]',
        '[data-testid="activity-timeline-loading"]',
        'text=/activity timeline failed to load/i',
      ].join(", "),
    );
    await expect(candidates.first()).toBeVisible({ timeout: 20_000 });

    // 5. The dashboard header must be present — proves the admin shell
    //    actually rendered, not a half-mounted error page.
    await expect(
      page.getByRole("heading", { name: /dashboard/i }).first(),
    ).toBeVisible();
  });
});
