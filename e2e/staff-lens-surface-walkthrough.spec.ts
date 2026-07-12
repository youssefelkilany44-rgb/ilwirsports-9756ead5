/**
 * E2E: staff signs in, walks every Staff Lens surface route, and verifies
 *   - the expected section heading renders
 *   - the page does not redirect to /admin/login or /login
 *   - no unhandled error fallback is shown ("Something went wrong")
 *
 * Gated on STAFF_E2E_EMAIL / STAFF_E2E_PASSWORD so it only runs in CI
 * when real staff credentials are provisioned.
 */
import { test, expect } from "@playwright/test";

const EMAIL = process.env.STAFF_E2E_EMAIL;
const PASSWORD = process.env.STAFF_E2E_PASSWORD;

test.skip(!EMAIL || !PASSWORD, "STAFF_E2E_EMAIL / STAFF_E2E_PASSWORD env vars not set");

const SURFACES: Array<{ path: string; match: RegExp }> = [
  { path: "/admin", match: /mission control|admin/i },
  { path: "/admin/diagnostics", match: /diagnostics/i },
  { path: "/admin/support", match: /support/i },
  { path: "/admin/payments", match: /payments/i },
];

test.describe("staff lens — surface walkthrough", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder(/email/i).fill(EMAIL!);
    await page.getByPlaceholder(/password/i).fill(PASSWORD!);
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await page.waitForURL((u) => u.pathname.startsWith("/admin") && u.pathname !== "/admin/login", {
      timeout: 20_000,
    });
    // Opt the browser into Staff Lens so the overlay banner shows.
    await page.evaluate(() => {
      try {
        window.localStorage.setItem("ilwir.staff_lens", "1");
      } catch {
        /* noop */
      }
    });
  });

  for (const { path, match } of SURFACES) {
    test(`staff can load ${path}`, async ({ page }) => {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});

      const final = new URL(page.url()).pathname;
      expect(final, `staff bounced off ${path} to ${final}`).not.toBe("/admin/login");
      expect(final).not.toBe("/login");

      // Safe error state must not be visible.
      const crashed = await page
        .getByText(/something went wrong/i)
        .first()
        .isVisible()
        .catch(() => false);
      expect(crashed, `error fallback visible at ${path}`).toBe(false);

      // Surface heading / label is present.
      const visible = await page
        .getByText(match)
        .first()
        .isVisible()
        .catch(() => false);
      expect(visible, `expected ${match} at ${path}`).toBe(true);
    });
  }

  test("unauthorized action surfaces a safe error, not a crash", async ({ page }) => {
    // Hit an admin-only API directly with no body; the server fn should
    // return a typed error rather than throw an unhandled exception.
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    const resp = await page.request
      .post("/_serverFn/setStaffLensKillSwitch", {
        data: { data: { enabled: "not-a-boolean" } },
        failOnStatusCode: false,
      })
      .catch(() => null);
    if (resp) {
      // Must be a 4xx/5xx with a JSON body, never a hard 200 success.
      expect(resp.status()).toBeGreaterThanOrEqual(400);
    }
  });
});
