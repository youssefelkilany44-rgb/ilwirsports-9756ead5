/**
 * Task 1 — E2E: host can lock and then unlock a session from the
 * ManageSessionSheet without leaving the page or seeing stale state.
 *
 * Contract:
 *   - Open /sessions/:id, open Manage session sheet.
 *   - Click "Lock joins" → row label flips to "Reopen joins", still on the
 *     same URL, sheet stays open.
 *   - Click "Reopen joins" → row label flips back to "Lock joins", still
 *     on the same URL.
 *   - No hydration/nesting console errors during the flow.
 *
 * Skips unless standard host fixtures are provided.
 */
import { test, expect } from "@playwright/test";
import { collectHydrationConsoleErrors } from "./_helpers/console-hydration";

const HOST_EMAIL = process.env.TEST_HOST_EMAIL;
const HOST_PASSWORD = process.env.TEST_HOST_PASSWORD;
const SESSION_ID = process.env.TEST_HOST_SESSION_ID;

test.describe("session lock — host round-trip", () => {
  test.skip(
    !HOST_EMAIL || !HOST_PASSWORD || !SESSION_ID,
    "Requires TEST_HOST_EMAIL / TEST_HOST_PASSWORD / TEST_HOST_SESSION_ID",
  );

  test("host locks then unlocks without leaving the sheet or page", async ({ page }) => {
    const probe = collectHydrationConsoleErrors(page);

    await page.goto("/auth");
    await page.getByLabel(/email/i).fill(HOST_EMAIL!);
    await page.getByLabel(/password/i).fill(HOST_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/(home|discover|sessions)/);

    const detailUrl = `/sessions/${SESSION_ID}`;
    await page.goto(detailUrl);
    await page.getByRole("button", { name: /manage session/i }).click();

    const lockRow = page.locator('[data-session-lock-button="true"]');
    await expect(lockRow).toBeVisible();

    const initialText = (await lockRow.innerText()).toLowerCase();
    const startedLocked = initialText.includes("reopen");

    // Lock (or unlock first if it started locked)
    await lockRow.click();
    await expect(lockRow).toHaveText(startedLocked ? /lock joins/i : /reopen joins/i, {
      timeout: 10_000,
    });
    expect(page.url()).toContain(detailUrl);

    // Toggle back
    await lockRow.click();
    await expect(lockRow).toHaveText(startedLocked ? /reopen joins/i : /lock joins/i, {
      timeout: 10_000,
    });
    expect(page.url()).toContain(detailUrl);

    // Sheet is still open (Back to menu affordance not required on root menu).
    await expect(page.getByRole("button", { name: /manage session/i })).toBeVisible();

    expect(probe.errors, probe.errors.join("\n")).toEqual([]);
    probe.stop();
  });
});
