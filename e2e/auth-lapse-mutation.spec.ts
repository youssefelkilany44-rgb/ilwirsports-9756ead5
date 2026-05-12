/**
 * E2E: a protected mutation that returns 403 must
 *  (a) trigger the friendly "session expired" UI (or a /login redirect),
 *  (b) mark the auth-lapse flag, and
 *  (c) clear it after the user signs in again / refreshes the session.
 *
 * We force 403 on every server-fn POST and trigger any visible mutation
 * button on the page. If no mutation surface is reachable unauthenticated,
 * the test skips with a clear message.
 */
import { test, expect, type Page } from "@playwright/test";

async function force403OnMutations(page: Page) {
  await page.route("**/_serverFn/**", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      return route.fulfill({
        status: 403,
        contentType: "text/plain",
        body: "Forbidden: forced",
      });
    }
    return route.continue();
  });
}

async function clickAnyMutation(page: Page): Promise<boolean> {
  // Try common mutation buttons. Any one that exists is enough to trip a
  // POST to a server-fn.
  const candidates = [
    /save/i,
    /create/i,
    /join/i,
    /request to join/i,
    /book/i,
    /add to cart/i,
    /follow/i,
    /like/i,
  ];
  for (const re of candidates) {
    const btn = page.getByRole("button", { name: re }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => undefined);
      return true;
    }
  }
  return false;
}

test("403 from a protected mutation triggers session-expired UI and clears lapse on recovery", async ({
  page,
}) => {
  await force403OnMutations(page);

  await page.goto("/sessions", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});

  if (page.url().includes("/login")) {
    test.skip(true, "Sign in to the preview to exercise mutation flows");
  }

  const triggered = await clickAnyMutation(page);
  test.skip(!triggered, "No reachable mutation button on /sessions in this state");

  // Either the friendly UI appears (queryCache caught the auth error and
  // the boundary rendered AuthLapseEmpty) OR the lapse listener navigated
  // softly to /login. Both are acceptable recovery paths.
  const refresh = page.getByRole("button", { name: /refresh session/i }).first();
  const outcome = await Promise.race([
    refresh.waitFor({ state: "visible", timeout: 8_000 }).then(() => "ui" as const),
    page.waitForURL(/\/login/, { timeout: 8_000 }).then(() => "login" as const),
  ]).catch(() => null);

  expect(outcome, "expected session-expired UI or redirect to /login").not.toBeNull();

  // Verify the lapse flag was set at some point.
  const lapsedDuring = await page.evaluate(async () => {
    try {
      const mod: any = await import("/src/lib/auth-lapse.ts");
      return !!mod.isAuthLapsed?.();
    } catch {
      return false;
    }
  });

  if (outcome === "ui") {
    expect(lapsedDuring).toBe(true);

    // Recovery: stop forcing 403, click Refresh session, lapse should clear.
    await page.unroute("**/_serverFn/**");
    await refresh.click();
    await expect(refresh).toBeHidden({ timeout: 8_000 });

    const lapsedAfter = await page.evaluate(async () => {
      try {
        const mod: any = await import("/src/lib/auth-lapse.ts");
        return !!mod.isAuthLapsed?.();
      } catch {
        return false;
      }
    });
    expect(lapsedAfter).toBe(false);
  }
});
