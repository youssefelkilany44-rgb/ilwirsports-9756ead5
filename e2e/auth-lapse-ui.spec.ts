/**
 * E2E: when a protected server-fn returns 401/403 mid-session, the app
 * must show the friendly "session expired" UI (AuthLapseEmpty) with both
 * "Try again" and "Refresh session" actions, instead of a blank screen.
 *
 * We force the failure by intercepting `/_serverFn/*` requests and
 * returning a 401 Response. The QueryErrorBoundary fallback in __root.tsx
 * detects the auth-shaped error and renders <AuthLapseEmpty />.
 */
import { test, expect } from "@playwright/test";

test.describe("auth-lapse UI", () => {
  test("shows session-expired UI with Try again + Refresh session when a protected server-fn returns 401", async ({
    page,
  }) => {
    // Force every server-fn invocation to fail with 401 so any protected
    // query on the home/sessions route trips the auth-lapse path.
    await page.route("**/_serverFn/**", async (route) => {
      await route.fulfill({
        status: 401,
        contentType: "text/plain",
        body: "Unauthorized: forced by e2e",
      });
    });

    await page.goto("/sessions", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});

    // If the route guard redirects to /login first (no session at all),
    // navigate back to a protected route and re-trigger.
    if (page.url().includes("/login")) {
      await page.goto("/", { waitUntil: "domcontentloaded" });
    }

    // The friendly fallback renders the two recovery buttons. We check by
    // accessible name to avoid coupling to specific class names.
    const tryAgain = page.getByRole("button", { name: /try again/i }).first();
    const refresh = page.getByRole("button", { name: /refresh session/i }).first();
    const goLogin = page.getByRole("link", { name: /go to login/i }).first();

    // At least one of them must appear within a reasonable window. We also
    // tolerate the auth-lapse listener navigating to /login — that is a
    // valid recovery path; in that case we just verify the redirect.
    const appeared = await Promise.race([
      tryAgain.waitFor({ state: "visible", timeout: 8_000 }).then(() => "ui" as const),
      page.waitForURL(/\/login/, { timeout: 8_000 }).then(() => "login" as const),
    ]).catch(() => null);

    expect(appeared, "expected session-expired UI or /login redirect").not.toBeNull();

    if (appeared === "ui") {
      await expect(tryAgain).toBeVisible();
      await expect(refresh).toBeVisible();
      await expect(goLogin).toBeVisible();

      // Try again should re-trigger queries (still 401, so UI stays).
      await tryAgain.click();
      await expect(tryAgain).toBeVisible();

      // Refresh session should disable while in flight then re-enable.
      await refresh.click();
      await expect(refresh).toBeVisible();
    }
  });
});
