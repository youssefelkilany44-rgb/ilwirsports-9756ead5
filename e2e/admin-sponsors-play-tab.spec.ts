import { test, expect } from "@playwright/test";

/**
 * Smoke: /admin/sponsors loads and the Play Page tab renders + switches.
 *
 * Requires an admin-authenticated storage state (set ADMIN_STORAGE_STATE
 * env var). When not provided, the test is skipped instead of failing,
 * so it can run as a smoke gate without blocking PRs that lack admin
 * credentials.
 */
const STORAGE = process.env.ADMIN_STORAGE_STATE;

test.describe("/admin/sponsors — Play Page tab smoke", () => {
  test.skip(!STORAGE, "Set ADMIN_STORAGE_STATE to run this smoke test");

  test("renders both tabs and switches to Play Page", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: STORAGE });
    const page = await ctx.newPage();

    const res = await page.goto("/admin/sponsors", { waitUntil: "domcontentloaded" });
    expect(res?.status() ?? 0).toBeLessThan(400);
    expect(page.url()).toMatch(/\/admin\/sponsors/);

    // Both tabs visible.
    const allTab = page.getByRole("button", { name: /All Sponsors/i });
    const playTab = page.getByRole("button", { name: /Play Page/i });
    await expect(allTab).toBeVisible({ timeout: 10_000 });
    await expect(playTab).toBeVisible();

    // Switch to Play Page tab; section should render without throwing.
    await playTab.click();
    await expect(page.getByText(/Adsterra|Play Page Sponsors|Preview \/play/i).first()).toBeVisible(
      { timeout: 10_000 },
    );

    // Switch back to All Sponsors.
    await allTab.click();
    await expect(allTab).toHaveAttribute("data-active", "true");

    await ctx.close();
  });
});
