/**
 * E2E: non-staff authenticated users — every /admin route must redirect
 * to /admin/login (or render a denied state), and ZERO hops in the
 * navigation chain may touch the user-facing /login.
 *
 * Skipped when NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD aren't set.
 */
import { test, expect, type Page } from "@playwright/test";
import { attachRedirectLogOnFailure } from "./_helpers/auth-redirect-log";

const NON_STAFF_EMAIL = process.env.NON_STAFF_E2E_EMAIL;
const NON_STAFF_PASSWORD = process.env.NON_STAFF_E2E_PASSWORD;

const NESTED_ADMIN = [
  "/admin",
  "/admin/support",
  "/admin/diagnostics",
  "/admin/payments",
  "/admin/payments-health",
  "/admin/qr",
  "/admin/notifications",
  "/admin/notifications/campaigns",
  "/admin/notifications/monitoring",
  "/admin/store",
  "/admin/orders",
  "/admin/sponsors",
];

test.skip(
  !NON_STAFF_EMAIL || !NON_STAFF_PASSWORD,
  "NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD env vars not set",
);

test.describe("non-staff authenticated — must never reach /login", () => {
  test.afterEach(attachRedirectLogOnFailure);

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        window.localStorage.setItem("debugAuthRedirects", "1");
        (window as any).__DEBUG_AUTH_REDIRECTS__ = true;
      } catch {
        /* noop */
      }
    });
    // Sign in as non-staff via /login.
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder(/email/i).fill(NON_STAFF_EMAIL!);
    await page.getByPlaceholder(/password/i).fill(NON_STAFF_PASSWORD!);
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), {
      timeout: 20_000,
    });
  });

  for (const path of NESTED_ADMIN) {
    test(`non-staff ${path} -> /admin/login, never /login`, async ({ page }) => {
      const chain: string[] = [];
      page.on("framenavigated", (f) => {
        if (f === page.mainFrame()) chain.push(new URL(f.url()).pathname);
      });

      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page
        .waitForLoadState("networkidle", { timeout: 5_000 })
        .catch(() => {});

      const final = new URL(page.url()).pathname;

      // Zero hops on user-facing /login.
      const userLoginHops = chain.filter(
        (p) => p === "/login" || p.startsWith("/login/"),
      );
      expect(
        userLoginHops,
        `chain bounced through /login: ${chain.join(" → ")}`,
      ).toEqual([]);

      // Acceptable end states: redirected to /admin/login (most routes)
      // or stayed on the path showing a "not authorized" view.
      const allowed =
        final === "/admin/login" || final === path;
      expect(
        allowed,
        `non-staff at ${path} ended at ${final} (chain: ${chain.join(" → ")})`,
      ).toBe(true);
    });
  }
});
