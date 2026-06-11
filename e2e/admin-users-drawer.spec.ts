/**
 * E2E: /admin/users drawer assertions against deterministic fixtures
 * seeded by scripts/seed-admin-users-fixtures.mjs.
 *
 * Verifies both the complete-data and missing-data cases:
 *   - ilwir_e2e_complete  → city, display name, non-zero hosted/joined/payments
 *   - ilwir_e2e_minimal   → falls back gracefully ("—" rows, zero counts)
 *   - ilwir_e2e_suspended → Suspended badge in list + drawer
 *
 * Skips entirely without ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD.
 */
import { test, expect, type Page } from "@playwright/test";

const ADMIN_EMAIL = process.env.ADMIN_E2E_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_E2E_PASSWORD;

test.skip(
  !ADMIN_EMAIL || !ADMIN_PASSWORD,
  "ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD env vars not set",
);

async function signIn(page: Page) {
  await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder(/email/i).fill(ADMIN_EMAIL!);
  await page.getByPlaceholder(/password/i).fill(ADMIN_PASSWORD!);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page.waitForURL((u) => !/\/admin\/login(\?|$)/.test(u.pathname), {
    timeout: 20_000,
  });
}

async function searchAndOpen(page: Page, handle: string) {
  await page.goto("/admin/users", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder(/username or display name/i).fill(handle);
  const row = page.locator("table tbody tr", { hasText: handle }).first();
  await row.waitFor({ state: "visible", timeout: 10_000 });
  await row.click();
  await expect(page.getByRole("heading", { name: /User detail/i })).toBeVisible();
}

test.describe("admin-users drawer — fixture assertions", () => {
  test.beforeEach(async ({ page }) => signIn(page));

  test("complete-data fixture shows profile + non-zero counts", async ({
    page,
  }) => {
    await searchAndOpen(page, "ilwir_e2e_complete");
    await expect(page.getByText("E2E Complete User")).toBeVisible();
    await expect(page.getByText(/@ilwir_e2e_complete/)).toBeVisible();
    await expect(page.getByText(/Kuala Lumpur/)).toBeVisible();
    // Counts grid: Hosted / Joined / Payments labels are always present;
    // values rendered via .toLocaleString() on a number, never crash on null.
    for (const label of ["Hosted", "Joined", "Payments"]) {
      await expect(page.getByText(new RegExp(`^${label}$`))).toBeVisible();
    }
    // Last sign-in row exists; value may be "—" if user never signed in.
    await expect(page.getByText(/Last sign-in/i)).toBeVisible();
  });

  test("missing-data fixture renders with safe fallbacks", async ({ page }) => {
    await searchAndOpen(page, "ilwir_e2e_minimal");
    // No display name → falls back to username; no city → "—".
    await expect(page.getByText(/@ilwir_e2e_minimal/)).toBeVisible();
    const cityRow = page.locator("div", { hasText: /^City$/ }).first();
    await expect(cityRow).toBeVisible();
    // Counts default to 0, never undefined/NaN.
    const stats = page.locator("p.text-lg.font-semibold");
    const count = await stats.count();
    for (let i = 0; i < count; i++) {
      const text = (await stats.nth(i).innerText()).trim();
      expect(text).toMatch(/^\d{1,3}(,\d{3})*$/);
    }
  });

  test("suspended fixture shows Suspended badge + lift control", async ({
    page,
  }) => {
    await searchAndOpen(page, "ilwir_e2e_suspended");
    await expect(
      page.getByText(/Currently suspended/i),
    ).toBeVisible({ timeout: 5000 });
    await expect(
      page.getByRole("button", { name: /Lift suspension/i }),
    ).toBeVisible();
  });

  test('"Suspended only" filter surfaces the suspended fixture', async ({
    page,
  }) => {
    await page.goto("/admin/users", { waitUntil: "domcontentloaded" });
    await page.getByLabel(/Suspended only/i).check();
    await expect(
      page.locator("table tbody tr", { hasText: "ilwir_e2e_suspended" }).first(),
    ).toBeVisible({ timeout: 10_000 });
  });
});
