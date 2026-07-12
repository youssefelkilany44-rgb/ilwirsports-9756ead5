import { test, expect } from "@playwright/test";

/**
 * Simulate RLS-denied (42501) responses for a club-session detail and assert
 * the UI renders the tailored screen (login / join-club / host-only) instead
 * of a blank error. Each test forces a known sub-case via route interception.
 */

const SESSION_URL = "/sessions/test-rls-session";

async function stubPostgrestError(page: any, body: { message: string; code?: string }) {
  await page.route(/\/rest\/v1\/.*sessions.*/, (route: any) =>
    route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({
        code: body.code ?? "42501",
        message: body.message,
        details: null,
        hint: null,
      }),
    }),
  );
}

test.describe("RLS-denied club session", () => {
  test("redirects unauthenticated user to /auth screen", async ({ page }) => {
    await stubPostgrestError(page, { message: "User must be authenticated" });
    await page.goto(SESSION_URL);
    const loginCta = page.getByTestId("permission-cta-login");
    await expect(loginCta.or(page.locator('input[type="email"], a[href="/auth"]'))).toBeVisible({
      timeout: 8000,
    });
  });

  test("non-member sees Join club CTA", async ({ page }) => {
    await stubPostgrestError(page, { message: "User must be a member of this club" });
    await page.goto(SESSION_URL);
    await expect(page.getByRole("heading", { name: /members only/i })).toBeVisible({
      timeout: 8000,
    });
    await expect(page.getByTestId("permission-cta-join-club")).toBeVisible();
  });

  test("non-host sees Host only screen", async ({ page }) => {
    await stubPostgrestError(page, { message: "Only host can cancel this session" });
    await page.goto(SESSION_URL);
    await expect(page.getByRole("heading", { name: /host only/i })).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId("permission-cta-host-back")).toBeVisible();
  });

  test("generic 42501 renders Access Denied + Contact Support", async ({ page }) => {
    await stubPostgrestError(page, { message: "permission denied for table sessions" });
    await page.goto(SESSION_URL);
    await expect(page.getByRole("heading", { name: /access denied/i })).toBeVisible({
      timeout: 8000,
    });
    await expect(page.getByTestId("permission-cta-support")).toBeVisible();
  });
});
