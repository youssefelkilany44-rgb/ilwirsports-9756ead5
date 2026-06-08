/**
 * authBoot failure & retry — E2E smoke.
 *
 * Two concerns owned here, kept in one spec so CI exit-code reflects
 * "the protected shells handle boot failure correctly":
 *
 *   1. Failure injection — `?e2e_auth_boot=fail` flips <AuthBootGate />
 *      into its error state immediately. We assert the error UI is
 *      visible, the retry button works, and protected admin/onboarding
 *      chrome never appears before `auth-boot-loading` / `auth-boot-error`
 *      resolves to children.
 *
 *   2. Flash guard — at every transition we assert that if the gate's
 *      loading sentinel is on the page, NO element marked
 *      `data-protected-shell` is also rendered. This is the structural
 *      regression check for the historical "admin chrome flashes
 *      before redirect" bug.
 *
 * Spec contract: docs/redirect-allowlist.md
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080";

/**
 * Assert the page never shows protected chrome while AuthBootGate is
 * still in its loading or error state. Polls a handful of times to
 * cover the redirect/transition window.
 */
async function assertNoProtectedFlash(page: Page) {
  for (let i = 0; i < 5; i++) {
    const gateBusy = await page
      .locator('[data-testid="auth-boot-loading"], [data-testid="auth-boot-error"]')
      .count();
    if (gateBusy === 0) return;
    const protectedChrome = await page.locator("[data-protected-shell]").count();
    expect(
      protectedChrome,
      "protected shell rendered while AuthBootGate was still busy — redirect-loop / flash regression",
    ).toBe(0);
    await page.waitForTimeout(120);
  }
}

test.describe("AuthBootGate failure injection", () => {
  test("admin shell shows error UI when boot fails, retry recovers", async ({ page }) => {
    await page.goto(`${BASE}/admin?e2e_auth_boot=fail`);
    await assertNoProtectedFlash(page);

    // Error UI is on screen with retry affordance.
    await expect(page.getByTestId("auth-boot-error")).toBeVisible();
    await expect(page.getByTestId("auth-boot-error-message")).toContainText(/e2e|session/i);
    const retry = page.getByTestId("auth-boot-retry");
    await expect(retry).toBeVisible();

    // Click retry — the seam is cleared, gate re-runs authBoot.ready().
    await retry.click();

    // We don't assert on a specific protected route here (unauth users
    // get redirected by admin's beforeLoad); the contract is that the
    // error UI goes away once authBoot resolves, which proves the retry
    // re-ran the gate instead of staying stuck.
    await expect(page.getByTestId("auth-boot-error")).toBeHidden({ timeout: 5_000 });
    await assertNoProtectedFlash(page);
  });

  test("onboarding shell shows error UI when boot fails", async ({ page }) => {
    await page.goto(`${BASE}/onboarding?e2e_auth_boot=fail`);
    await assertNoProtectedFlash(page);
    await expect(page.getByTestId("auth-boot-error")).toBeVisible();
    await expect(page.getByTestId("auth-boot-retry")).toBeVisible();
  });
});

test.describe("protected-UI flash guard", () => {
  for (const route of ["/admin", "/onboarding"] as const) {
    test(`no protected chrome before AuthBootGate resolves: ${route}`, async ({ page }) => {
      await page.goto(`${BASE}${route}`, { waitUntil: "commit" });
      await assertNoProtectedFlash(page);
    });
  }
});
