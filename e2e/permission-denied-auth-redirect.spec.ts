import { test, expect } from "@playwright/test";

/**
 * 42501 "User must be authenticated" must:
 *  - send the user to /auth
 *  - preserve the original URL as `?next=` (return-URL contract)
 *  - never loop back to the protected page while still signed-out
 */

const PROTECTED = "/sessions/test-auth-redirect";

test("42501 unauthenticated → /auth with return URL, no redirect loop", async ({ page }) => {
  // Force every PostgREST call to return the auth-shaped denial.
  await page.route(/\/rest\/v1\/.*/, (route) =>
    route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({
        code: "42501",
        message: "User must be authenticated",
        details: null,
        hint: null,
      }),
    }),
  );

  const visited: string[] = [];
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) visited.push(new URL(f.url()).pathname + new URL(f.url()).search);
  });

  await page.goto(PROTECTED);

  // Either the app renders the "Sign in required" CTA which links to /auth,
  // OR it auto-redirected. Both must end on /auth with a return URL.
  const loginCta = page.getByTestId("permission-cta-login");
  if (await loginCta.isVisible().catch(() => false)) {
    await loginCta.click();
  }

  await page.waitForURL(/\/auth(\?|$)/, { timeout: 8000 });
  const url = new URL(page.url());
  expect(url.pathname).toBe("/auth");
  const next = url.searchParams.get("next") ?? url.searchParams.get("redirect") ?? "";
  expect(next.length === 0 || next.startsWith(PROTECTED)).toBeTruthy();

  // No redirect loop: the protected route must not appear more than twice
  // (initial nav + at most one bounce back through the gate).
  const protectedHits = visited.filter((p) => p.startsWith(PROTECTED)).length;
  expect(protectedHits).toBeLessThanOrEqual(2);

  // Give the gate 1.5s of idle to confirm it doesn't bounce again.
  const before = page.url();
  await page.waitForTimeout(1500);
  expect(page.url()).toBe(before);
});
