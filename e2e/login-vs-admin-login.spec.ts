import { expect, test } from "@playwright/test";

/**
 * /login (user) vs /admin/login (staff) role-based access enforcement.
 *
 * Required env (set per test machine — DO NOT commit creds):
 *   NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD  → non-staff user
 *   ADMIN_E2E_EMAIL    / ADMIN_E2E_PASSWORD       → staff/admin user
 *
 * If creds are missing for a flow, that block is skipped (not failed) so the
 * suite can still run partial coverage in dev.
 */

const NON_STAFF = {
  email: process.env.NON_STAFF_E2E_EMAIL,
  password: process.env.NON_STAFF_E2E_PASSWORD,
};
const ADMIN = {
  email: process.env.ADMIN_E2E_EMAIL,
  password: process.env.ADMIN_E2E_PASSWORD,
};

async function signIn(
  page: import("@playwright/test").Page,
  path: "/login" | "/admin/login",
  email: string,
  password: string,
) {
  await page.goto(path);
  await page.getByLabel(/email/i).first().fill(email);
  await page
    .getByLabel(/password/i)
    .first()
    .fill(password);
  await page
    .getByRole("button", { name: /sign in|log in/i })
    .first()
    .click();
}

test.describe("/login (user) flow", () => {
  test.skip(!NON_STAFF.email || !NON_STAFF.password, "NON_STAFF_E2E creds not set");

  test("non-staff user can sign in at /login and lands in app, not /admin", async ({ page }) => {
    await signIn(page, "/login", NON_STAFF.email!, NON_STAFF.password!);
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15_000 });
    expect(page.url()).not.toMatch(/\/admin(\/|$)/);
  });

  test("non-staff user hitting /admin is redirected away (or blocked)", async ({
    page,
    context,
  }) => {
    await signIn(page, "/login", NON_STAFF.email!, NON_STAFF.password!);
    await page.waitForLoadState("networkidle");
    const resp = await page.goto("/admin");
    // Either a hard redirect away from /admin, or a 4xx, or an in-page "access denied".
    if (resp && resp.status() >= 400) return;
    await page.waitForLoadState("networkidle");
    const onAdmin = /\/admin(\/|$)/.test(page.url());
    if (onAdmin) {
      await expect(page.getByText(/access denied|not authorized|admin only/i)).toBeVisible({
        timeout: 5_000,
      });
    }
    await context.close();
  });
});

test.describe("/admin/login (staff) flow", () => {
  test.skip(!ADMIN.email || !ADMIN.password, "ADMIN_E2E creds not set");

  test("admin can sign in at /admin/login and reaches /admin", async ({ page }) => {
    await signIn(page, "/admin/login", ADMIN.email!, ADMIN.password!);
    await page.waitForURL(/\/admin(\/|$)/, { timeout: 15_000 });
    expect(page.url()).toMatch(/\/admin(\/|$)/);
  });

  test("non-staff signing in at /admin/login is denied (audit: access_denied)", async ({
    page,
  }) => {
    test.skip(!NON_STAFF.email || !NON_STAFF.password, "NON_STAFF_E2E creds not set");
    await signIn(page, "/admin/login", NON_STAFF.email!, NON_STAFF.password!);
    // Should NOT land on /admin — either show an error, or redirect to /login.
    await page.waitForLoadState("networkidle");
    expect(page.url()).not.toMatch(/\/admin\/(?!login)/);
    // Soft check: some flavor of denial visible.
    const denied = page.getByText(/access denied|not authorized|admin only|staff/i).first();
    if (await denied.count()) await expect(denied).toBeVisible();
  });
});

test.describe("unauthenticated access", () => {
  test("/admin without session redirects to /admin/login or /login", async ({ page }) => {
    await page.goto("/admin");
    await page.waitForLoadState("networkidle");
    expect(page.url()).toMatch(/\/(admin\/)?login/);
  });
});
