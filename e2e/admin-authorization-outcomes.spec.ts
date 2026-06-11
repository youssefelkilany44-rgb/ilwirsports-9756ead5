/**
 * E2E: /admin/authorization-outcomes
 * - Admin can view the page and the timeline table renders without the
 *   "Forbidden" error banner.
 * - A normal (non-staff) user is redirected away or sees the Forbidden
 *   error from the gated server function.
 *
 * Required env:
 *   ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD
 *   NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD
 */
import { test, expect, type Page } from "@playwright/test";

const ADMIN_EMAIL = process.env.ADMIN_E2E_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_E2E_PASSWORD;
const USER_EMAIL = process.env.NON_STAFF_E2E_EMAIL;
const USER_PASSWORD = process.env.NON_STAFF_E2E_PASSWORD;

async function signIn(page: Page, email: string, password: string, loginPath: string) {
  await page.goto(loginPath, { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder(/email/i).fill(email);
  await page.getByPlaceholder(/password/i).fill(password);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page
    .waitForURL((u) => !/\/(admin\/)?login|\/auth/.test(u.pathname), { timeout: 20_000 })
    .catch(() => {});
}

test.describe("admin authorization outcomes — access", () => {
  test.skip(
    !ADMIN_EMAIL || !ADMIN_PASSWORD,
    "ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD env vars not set",
  );

  test("admin sees the table and no Forbidden error", async ({ page }) => {
    await signIn(page, ADMIN_EMAIL!, ADMIN_PASSWORD!, "/admin/login");
    await page.goto("/admin/authorization-outcomes", { waitUntil: "domcontentloaded" });

    await expect(page.getByRole("heading", { name: /authorization outcomes/i })).toBeVisible();
    await expect(page.getByTestId("authz-table")).toBeVisible();
    const err = page.getByTestId("authz-error");
    // either not present, or doesn't say Forbidden
    if (await err.count()) {
      await expect(err).not.toContainText(/forbidden/i);
    }
  });
});

test.describe("admin authorization outcomes — denied for normal users", () => {
  test.skip(
    !USER_EMAIL || !USER_PASSWORD,
    "NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD env vars not set",
  );

  test("non-admin is blocked (redirect or Forbidden)", async ({ page }) => {
    await signIn(page, USER_EMAIL!, USER_PASSWORD!, "/auth");
    await page.goto("/admin/authorization-outcomes", { waitUntil: "domcontentloaded" });

    // Two valid outcomes: redirected away from /admin/*, OR page renders but
    // the server fn surfaces "Forbidden" in the error banner.
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    const path = new URL(page.url()).pathname;
    if (path === "/admin/authorization-outcomes") {
      await expect(page.getByTestId("authz-error")).toContainText(/forbidden/i);
    } else {
      expect(path).not.toBe("/admin/authorization-outcomes");
    }
  });
});
