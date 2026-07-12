/**
 * E2E: Premium venue confirmation contracts
 *
 * Covers:
 *  1. Confirmation viewport hides raw URLs / raw coordinates (only collapsed
 *     "Advanced details" pane may carry them).
 *  2. Sticky Confirm CTA is visible without scrolling and is accessible.
 *  3. Thumbnail slot is rendered (image or graceful MapPin fallback).
 *  4. Social-proof chip slot is rendered with at least one chip.
 *  5. "Similar nearby" rail renders quick-switch tiles when ≥2 candidates.
 *  6. Forced save failure → no toast pre-confirm; after Confirm, inline error +
 *     Retry are visible and Retry re-fires the mutation.
 *
 * Skips cleanly when web search results / auth are unavailable.
 */
import { test, expect, type Page } from "@playwright/test";
import { installAnalyticsCollector, readEvents } from "./_helpers/venue-picker-analytics";

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, `Auth required for ${path}`);
  }
}

async function openPickerAndSelectWebVenue(page: Page) {
  await gotoOrSkip(page, "/sessions/new");
  const sportChip = page
    .getByRole("button", {
      name: /football|badminton|basketball|tennis|futsal|cricket|pickleball/i,
    })
    .first();
  if (await sportChip.count()) await sportChip.click().catch(() => {});

  const trigger = page
    .getByRole("button", { name: /pick a .* venue|pick a venue|selected venue/i })
    .first();
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await trigger.click();

  const sheet = page.locator('[role="dialog"]').last();
  await expect(sheet).toBeVisible();

  let webRow = sheet.locator('[data-testid^="venue-picker-web-result"]').first();
  if (!(await webRow.count())) {
    const search = sheet.getByPlaceholder(/search|venue/i).first();
    if (await search.count()) {
      await search.fill("park");
      await page.waitForTimeout(1200);
    }
    webRow = sheet.locator('[data-testid^="venue-picker-web-result"]').first();
  }
  if (!(await webRow.count())) {
    test.skip(true, "No web venue results reachable in this preview");
  }
  await webRow.click();

  await expect(sheet.locator('[data-testid="venue-picker-confirm-hero"]')).toBeVisible({
    timeout: 3_000,
  });
  return sheet;
}

test.describe("Premium venue confirmation", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 740 });
    await installAnalyticsCollector(page);
  });

  test("hero shows thumbnail slot + social-proof chips, no raw URLs/coords", async ({ page }) => {
    const sheet = await openPickerAndSelectWebVenue(page);

    // Thumbnail slot present (image or fallback tile).
    await expect(sheet.locator('[data-testid="venue-picker-confirm-thumb"]')).toBeVisible();

    // Social proof slot has at least one chip.
    const social = sheet.locator('[data-testid="venue-picker-confirm-social"]');
    await expect(social).toBeVisible();
    expect(await social.locator("span").count()).toBeGreaterThan(0);

    // Confirm CTA is in viewport without scrolling.
    const cta = sheet.locator('[data-testid="venue-picker-confirm-cta"]');
    await expect(cta).toBeVisible();
    const inView = await cta.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.top >= 0 && r.bottom <= (window.innerHeight || document.documentElement.clientHeight)
      );
    });
    expect(inView).toBe(true);

    // Hero must NOT show raw https:// links or 4+ decimal coordinates.
    const hero = sheet.locator('[data-testid="venue-picker-confirm-hero"]');
    const heroText = (await hero.textContent()) ?? "";
    expect(heroText).not.toMatch(/https?:\/\//);
    expect(heroText).not.toMatch(/-?\d+\.\d{4,}/);
  });

  test("Similar nearby rail renders when candidates exist (else skipped)", async ({ page }) => {
    const sheet = await openPickerAndSelectWebVenue(page);
    const rail = sheet.locator('[data-testid="venue-picker-similar-nearby"]');
    if (!(await rail.count())) {
      test.skip(true, "Not enough nearby alternatives in this preview");
    }
    await expect(rail).toBeVisible();
    const tiles = sheet.locator('[data-testid="venue-picker-similar-tile"]');
    expect(await tiles.count()).toBeGreaterThanOrEqual(2);
  });

  test("Similar nearby has an empty or limited state with keep searching", async ({ page }) => {
    const sheet = await openPickerAndSelectWebVenue(page);
    const rail = sheet.locator('[data-testid="venue-picker-similar-nearby"]');
    const empty = sheet.locator('[data-testid="venue-picker-similar-empty"]');

    await expect(rail.or(empty)).toBeVisible();
    if (await empty.count()) {
      await expect(empty).toContainText(
        /No close alternatives nearby|Limited alternatives nearby/i,
      );
      await expect(
        sheet.locator('[data-testid="venue-picker-similar-empty-search"]'),
      ).toBeVisible();
    }
  });

  test("Save failure shows inline error + Retry only after Confirm tap", async ({ page }) => {
    // Force every addHostVenueFn server-fn call to fail with a network error.
    await page.route("**/_serverFn/**addHostVenueFn**", (route) => route.abort());
    await page.route("**/api/**addHostVenueFn**", (route) => route.abort());

    const sheet = await openPickerAndSelectWebVenue(page);

    // Pre-confirm: no inline error, no toast.
    await expect(sheet.locator('[data-testid="venue-picker-confirm-error"]')).toHaveCount(0);
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);

    const cta = sheet.locator('[data-testid="venue-picker-confirm-cta"]');
    await cta.click();
    await expect(cta).toBeDisabled();

    // Inline error + Retry surfaced.
    const err = sheet.locator('[data-testid="venue-picker-confirm-error"]');
    await expect(err).toBeVisible({ timeout: 5_000 });
    const retry = sheet.locator('[data-testid="venue-picker-confirm-retry"]');
    await expect(retry).toBeVisible();

    // No toast — error stays anchored in-card.
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);

    // Retry re-fires the mutation (still aborted) and keeps the error visible.
    await retry.click();
    await expect(retry).toBeDisabled();
    await expect(err).toBeVisible();

    const events = await readEvents(page);
    expect(
      events.some((e) => e.name === "venues.web_save_failed" && typeof e.props.reason === "string"),
    ).toBe(true);
    expect(events.some((e) => e.name === "venues.web_save_retry_clicked")).toBe(true);
  });

  test("sticky actions and inline retry are keyboard reachable", async ({ page }) => {
    await page.route("**/_serverFn/**addHostVenueFn**", (route) => route.abort());
    await page.route("**/api/**addHostVenueFn**", (route) => route.abort());
    const sheet = await openPickerAndSelectWebVenue(page);

    const cta = sheet.locator('[data-testid="venue-picker-confirm-cta"]');
    await expect(cta).toBeFocused();
    await page.keyboard.press("Enter");

    const retry = sheet.locator('[data-testid="venue-picker-confirm-retry"]');
    await expect(retry).toBeVisible({ timeout: 5_000 });
    await retry.focus();
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(sheet.locator('[data-testid="venue-picker-confirm-error"]')).toBeVisible();
  });
});
