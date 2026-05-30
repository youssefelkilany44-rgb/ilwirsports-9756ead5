/**
 * E2E: authenticated staff/admin can access every /admin route without
 * any redirect to /admin/login (or /login).
 *
 * Requires seeded super-admin credentials:
 *   ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD
 * If unset, the entire suite is skipped (CI still runs the
 * unauthenticated guards via the other admin specs).
 *
 * For every route we:
 *   - assert no navigation in the chain hit /admin/login or /login
 *   - assert the final pathname equals the target
 *   - export the audit ring buffer on failure
 */
import { test, expect, type Page } from "@playwright/test";
import { attachRedirectLogOnFailure } from "./_helpers/auth-redirect-log";

const ADMIN_EMAIL = process.env.ADMIN_E2E_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_E2E_PASSWORD;

const ADMIN_ROUTES = [
  "/admin",
  "/admin/support",
  "/admin/diagnostics",
  "/admin/payments",
  "/admin/payments-health",
  "/admin/qr",
  "/admin/notifications",
  "/admin/notifications/campaigns",
  "/admin/notifications/monitoring",
];

test.skip(
  !ADMIN_EMAIL || !ADMIN_PASSWORD,
  "ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD env vars not set",
);

async function instrument(page: Page) {
  const chain: string[] = [];
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) chain.push(new URL(f.url()).pathname);
  });
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem("debugAuthRedirects", "1");
      (window as any).__DEBUG_AUTH_REDIRECTS__ = true;
    } catch {
      /* noop */
    }
  });
  return chain;
}

async function signInAsAdmin(page: Page) {
  await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder(/email/i).fill(ADMIN_EMAIL!);
  await page.getByPlaceholder(/password/i).fill(ADMIN_PASSWORD!);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page.waitForURL((u) => !/\/admin\/login(\?|$)/.test(u.pathname), {
    timeout: 20_000,
  });
}

test.describe("authenticated admin — full route access", () => {
  test.afterEach(attachRedirectLogOnFailure);

  for (const path of ADMIN_ROUTES) {
    test(`staff can load ${path} without bouncing to /admin/login`, async ({
      page,
    }) => {
      const chain = await instrument(page);
      await signInAsAdmin(page);

      // Reset chain after sign-in flow.
      chain.length = 0;
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page
        .waitForLoadState("networkidle", { timeout: 5_000 })
        .catch(() => {});

      const final = new URL(page.url()).pathname;
      const bounced = chain.some(
        (p) => p === "/admin/login" || p === "/login" || p.startsWith("/login/"),
      );
      expect(
        bounced,
        `chain bounced to a login page: ${chain.join(" → ")}`,
      ).toBe(false);
      expect(
        final,
        `final pathname ${final} should equal target ${path}`,
      ).toBe(path);
    });
  }
});
