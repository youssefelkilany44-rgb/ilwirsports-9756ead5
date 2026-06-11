/**
 * E2E: ChunkLoadError recovery.
 *
 * Forces dynamic-chunk requests to fail by blocking `/assets/*.js` and asserts:
 *  1. The "New version available — tap to refresh" toast appears
 *  2. The page reloads automatically, up to the MAX_RELOADS limit (2)
 *  3. After exceeding the limit, the manual refresh screen is shown
 *     instead of looping
 *
 * Run:
 *   PLAYWRIGHT_BASE_URL=https://id-preview--<id>.lovable.app \
 *     bunx playwright test e2e/chunk-load-recovery.spec.ts
 */
import { test, expect } from "@playwright/test";

const ROUTES = ["/sessions", "/venues", "/clubs"];

for (const route of ROUTES) {
  test(`ChunkLoadError on ${route} reloads up to the limit then shows manual screen`, async ({
    page,
  }) => {
    let reloadCount = 0;
    page.on("framenavigated", (f) => {
      if (f === page.mainFrame()) reloadCount++;
    });

    // Sabotage future dynamic chunk fetches so the recovery handler fires.
    await page.route(/\/assets\/.*\.js$/, (r) => r.abort("failed"));

    // First navigation: still loads the document shell; lazy chunks fail.
    await page.goto(route).catch(() => {});

    // The recovery toast (sonner) should appear briefly before the reload.
    const toast = page.getByText(/new version available/i);
    await expect(toast).toBeVisible({ timeout: 5000 });

    // Wait long enough for the auto-reload attempts to elapse (500ms each
    // + manual screen settle).
    await page.waitForTimeout(4000);

    // Manual refresh screen should now be on-screen.
    const manual = page.locator("#ilwir-manual-refresh");
    await expect(manual).toBeVisible();
    await expect(manual.getByRole("heading", { level: 1 })).toContainText(
      /new version is available/i,
    );
    await expect(manual.getByRole("button", { name: /refresh/i })).toBeVisible();

    // Hard cap: auto-reloads must not exceed MAX_RELOADS (2) + initial nav.
    expect(reloadCount).toBeLessThanOrEqual(1 /* initial */ + 2 /* MAX_RELOADS */);
  });
}
