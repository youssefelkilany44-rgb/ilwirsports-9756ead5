/**
 * E2E: Verify per-category empty states (Trending/Featured/Popular/Community/Host)
 * render with a "Show all venues" fallback button that resets the filter,
 * persistence across reloads via localStorage, analytics events fire with the
 * correct names + payload fields, and keyboard/focus order works on the
 * Trending → empty → Show all venues flow.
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

/**
 * Install an in-page analytics collector that captures every
 * `ilwir:analytics` CustomEvent emitted by src/lib/analytics.ts.
 */
async function installAnalyticsCollector(page: Page) {
  await page.addInitScript(() => {
    (window as any).__events = [] as Array<{ name: string; props: any }>;
    window.addEventListener("ilwir:analytics", (e: Event) => {
      const detail = (e as CustomEvent).detail;
      (window as any).__events.push({ name: detail?.name, props: detail?.props ?? {} });
    });
  });
}

async function readEvents(page: Page) {
  return page.evaluate(
    () => (window as any).__events as Array<{ name: string; props: any }>,
  );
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
      await installAnalyticsCollector(page);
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

      if (hasContent) {
        await expect(empty).toHaveCount(0);
        return;
      }

      await expect(empty).toBeVisible({ timeout: 10_000 });
      // Empty wrapper announces politely to AT users.
      await expect(empty).toHaveAttribute("role", "status");
      await expect(empty).toHaveAttribute("aria-live", "polite");
      if (cat === "trending") {
        await expect(empty).toContainText(/last 7 days/i);
      }

      // Analytics: category change event has the expected name + payload.
      const afterChip = await readEvents(page);
      const change = afterChip.find(
        (e) => e.name === "venue_picker_category_change" && e.props?.to === cat,
      );
      expect(change, `expected venue_picker_category_change → ${cat}`).toBeTruthy();
      expect(change!.props).toMatchObject({ to: cat, source: "chip" });
      expect(change!.props).toHaveProperty("from");
      expect(change!.props).toHaveProperty("sport_id");

      const showAll = sheet.locator('[data-testid="venue-picker-show-all"]');
      await expect(showAll).toBeVisible();
      await expect(showAll).toHaveAttribute("aria-label", "Show all venues");
      await showAll.click();
      await expect(
        sheet.locator('[data-testid="venue-picker-cat-all"]'),
      ).toHaveAttribute("aria-pressed", "true");

      // Analytics: Show-all-from-empty event fires with from=<cat>.
      const afterAll = await readEvents(page);
      const showAllEvt = afterAll.find(
        (e) => e.name === "venue_picker_show_all_from_empty",
      );
      expect(showAllEvt, "expected venue_picker_show_all_from_empty").toBeTruthy();
      expect(showAllEvt!.props).toMatchObject({ from: cat });
      expect(showAllEvt!.props).toHaveProperty("sport_id");

      // And a follow-up category change fired with source=empty_fallback.
      const fallbackChange = afterAll.find(
        (e) =>
          e.name === "venue_picker_category_change" &&
          e.props?.source === "empty_fallback" &&
          e.props?.to === "all",
      );
      expect(
        fallbackChange,
        "expected category_change with source=empty_fallback",
      ).toBeTruthy();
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

  test("keyboard focus order: Trending chip → Show all venues", async ({ page }) => {
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);
    const trending = sheet.locator('[data-testid="venue-picker-cat-trending"]');
    if (!(await trending.count())) test.skip(true, "Trending chip not rendered");

    // Activate Trending via keyboard.
    await trending.focus();
    await expect(trending).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(trending).toHaveAttribute("aria-pressed", "true");

    const empty = sheet.locator('[data-testid="venue-picker-empty-trending"]');
    if (!(await empty.isVisible().catch(() => false))) {
      test.skip(true, "Trending bucket has data — empty state not visible");
    }

    const showAll = sheet.locator('[data-testid="venue-picker-show-all"]');
    await expect(showAll).toBeVisible();
    // The fallback button must be reachable and activatable via keyboard.
    await showAll.focus();
    await expect(showAll).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      sheet.locator('[data-testid="venue-picker-cat-all"]'),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
