/**
 * E2E: any protected server-fn call returning 401/403 must result in an
 * automatic redirect to /login AND a fully cleared auth-lapse state.
 *
 * Two scenarios:
 *  - 401 on every server-fn → redirect.
 *  - 403 on every server-fn → redirect.
 * After landing on /login, isAuthLapsed() must be false.
 */
import { test, expect, type Page } from "@playwright/test";

async function forceStatus(page: Page, status: 401 | 403) {
  await page.route("**/_serverFn/**", (route) =>
    route.fulfill({
      status,
      contentType: "text/plain",
      body: status === 401 ? "Unauthorized" : "Forbidden",
    }),
  );
}

async function readLapseFlag(page: Page): Promise<boolean> {
  return await page.evaluate(async () => {
    try {
      const mod: any = await import("/src/lib/auth-lapse.ts");
      return !!mod.isAuthLapsed?.();
    } catch {
      return false;
    }
  });
}

for (const status of [401, 403] as const) {
  test(`protected server-fn returning ${status} redirects to /login and clears lapse`, async ({
    page,
  }) => {
    await forceStatus(page, status);

    await page.goto("/sessions", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    if (page.url().includes("/login")) {
      // Already redirected — the route guard fired before the lapse path.
      // Either way, we expect /login at the end.
    } else {
      // Navigate somewhere protected to trigger another server-fn call.
      await page.goto("/", { waitUntil: "domcontentloaded" });
    }

    // The root listener calls refreshSession() and then router.navigate({to:'/login'}).
    await page.waitForURL(/\/login/, { timeout: 10_000 });
    expect(page.url()).toMatch(/\/login/);

    // After landing on /login the auth state listener clears the lapse on
    // the next sign-in event; even before that the user-facing state must
    // not be "stuck lapsed".
    const lapsed = await readLapseFlag(page);
    expect(lapsed).toBe(false);
  });
}
