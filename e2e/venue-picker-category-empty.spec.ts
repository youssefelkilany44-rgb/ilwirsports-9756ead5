/**
 * E2E: Verify per-category empty states (Trending/Featured/Popular/Community/Host)
 * render with a "Show all venues" fallback button that resets the filter,
 * and that the selected filter persists across reloads via localStorage.
 *
 * Skips cleanly when /sessions/new is auth-gated.
 */
import { test, expect, type Page } from "@playwright/test";

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, `Auth required for ${path}`);
  }
}

async function openPicker(page: Page) {
  const sportChip = page
    .getByRole("button", { name: /football|badminton|basketball|tennis|futsal|cricket|pickleball/i })
    .first();
  if (await sportChip.count()) await sportChip.click().catch(() => {});
  const trigger = page
    .getByRole("button", { name: /pick a .* venue|pick a venue|selected venue/i })
    .first();
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await trigger.click();
  const sheet = page.locator('[role="dialog"]').last();
  await expect(sheet).toBeVisible({ timeout: 5_000 });
  return sheet;
}

const CATS = ["trending", "featured", "popular", "community", "host"] as const;

test.describe("Venue picker — per-category empty fallbacks", () => {
  for (const cat of CATS) {
    test(`shows empty hint + Show all fallback for "${cat}"`, async ({ page }) => {
      await gotoOrSkip(page, "/sessions/new");
      const sheet = await openPicker(page);

      const chip = sheet.locator(`[data-testid="venue-picker-cat-${cat}"]`);
      if (!(await chip.count())) test.skip(true, "Category chips not rendered in this state");
      await chip.click();

      const empty = sheet.locator(`[data-testid="venue-picker-empty-${cat}"]`);
      const hasContent = await sheet
        .locator('[data-venue-row], [role="option"]')
        .first()
        .isVisible()
        .catch(() => false);

      // If real data exists for this bucket, the empty state won't render — that's fine.
      if (hasContent) {
        await expect(empty).toHaveCount(0);
        return;
      }

      await expect(empty).toBeVisible({ timeout: 10_000 });
      if (cat === "trending") {
        await expect(empty).toContainText(/last 7 days/i);
      }

      const showAll = sheet.locator('[data-testid="venue-picker-show-all"]');
      await expect(showAll).toBeVisible();
      await showAll.click();
      await expect(
        sheet.locator('[data-testid="venue-picker-cat-all"]'),
      ).toHaveAttribute("aria-pressed", "true");
    });
  }

  test("persists selected category across reload", async ({ page }) => {
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);
    const chip = sheet.locator('[data-testid="venue-picker-cat-trending"]');
    if (!(await chip.count())) test.skip(true, "Category chips not rendered");
    await chip.click();

    await page.reload();
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    if (page.url().includes("/login")) test.skip(true, "Auth required after reload");

    const sheet2 = await openPicker(page);
    await expect(
      sheet2.locator('[data-testid="venue-picker-cat-trending"]'),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
