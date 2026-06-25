import { test, expect } from "@playwright/test";

/**
 * Verifies the session-title auto-overwrite behaviour on /sessions/new:
 *   1. Picking a sport auto-fills the title from the sport's seed.
 *   2. Picking a different sport overwrites the title again.
 *   3. "Lock title" prevents the next sport change from overwriting.
 *   4. "Undo title" restores the previously auto-replaced title.
 *
 * Auth: relies on the standard Playwright auth state (see playwright.config).
 * If the host wizard requires auth, this test is opted into the project's
 * authenticated browser context like the other /sessions e2e specs.
 */
test.describe("session title auto-sync wizard", () => {
  test("auto-overwrite, lock, and undo behave correctly across sport picks", async ({
    page,
  }) => {
    await page.goto("/sessions/new", { waitUntil: "domcontentloaded" });

    const titleInput = page.getByLabel("Session title", { exact: true });
    await expect(titleInput).toBeVisible();

    // Pick the first sport pill — title should auto-fill.
    const sportButtons = page.getByRole("button", { name: /sport/i });
    const sports = page.locator('[data-testid^="sport-pick-"]');
    const sportCount = await sports.count();
    test.skip(sportCount < 2, "needs at least 2 sport options to test sync");

    await sports.nth(0).click();
    const firstAuto = await titleInput.inputValue();
    expect(firstAuto.length).toBeGreaterThan(0);

    // Pick a second sport — title should change.
    await sports.nth(1).click();
    const secondAuto = await titleInput.inputValue();
    expect(secondAuto).not.toBe(firstAuto);

    // Undo button should appear and restore the previous title.
    const undoBtn = page.getByRole("button", { name: /undo title/i });
    await expect(undoBtn).toBeVisible();
    await undoBtn.click();
    await expect(titleInput).toHaveValue(firstAuto);

    // Lock the title, then pick a third sport — title must NOT change.
    const lockToggle = page.getByLabel(/lock title/i);
    await lockToggle.check();
    const locked = await titleInput.inputValue();
    await sports.nth(0).click();
    await expect(titleInput).toHaveValue(locked);
    await expect(
      page.getByRole("status", { name: /manual edits locked/i }).or(
        page.locator('text=/manual edits locked/i'),
      ),
    ).toBeVisible();
  });
});
