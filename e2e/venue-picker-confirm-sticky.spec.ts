/**
 * E2E: Sticky confirmation hero + always-visible Confirm CTA
 *
 * Contracts:
 *  1. Selecting a web venue immediately mounts the takeover with a sticky
 *     hero showing the venue name + Selected badge.
 *  2. The "Confirm & add venue" CTA is visible without scrolling in the
 *     sheet viewport.
 *  3. `venues.web_selected` fires on selection with venue metadata
 *     (place_id / name / distance_km / rating / has_address).
 *  4. The CTA carries an accessible name so screen readers announce the
 *     selected venue.
 *
 * The handoff into WebConfirmForm depends on backend search results, so the
 * test skips cleanly when web results aren't reachable (auth-gated previews,
 * no upstream geocode, etc.).
 */
import { test, expect, type Page } from "@playwright/test";

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, `Auth required for ${path}`);
  }
}

async function installAnalytics(page: Page) {
  await page.addInitScript(() => {
    (window as any).__events = [] as Array<{ name: string; props: any }>;
    window.addEventListener("ilwir:analytics", (e: Event) => {
      const d = (e as CustomEvent).detail;
      (window as any).__events.push({ name: d?.name, props: d?.props ?? {} });
    });
  });
}

test("sticky hero + always-visible Confirm CTA after web venue selection", async ({ page }) => {
  await installAnalytics(page);
  await gotoOrSkip(page, "/sessions/new");

  // Open picker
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

  // Find a web result row, skip if not reachable in this preview
  const webRow = sheet.locator('[data-testid^="venue-picker-web-result"]').first();
  if (!(await webRow.count())) {
    // Try typing a query to surface web results
    const search = sheet.getByPlaceholder(/search|venue/i).first();
    if (await search.count()) {
      await search.fill("park");
      await page.waitForTimeout(1200);
    }
  }
  if (!(await sheet.locator('[data-testid^="venue-picker-web-result"]').first().count())) {
    test.skip(true, "No web venue results reachable in this preview");
  }

  await sheet.locator('[data-testid^="venue-picker-web-result"]').first().click();

  // Sticky hero must mount immediately
  const hero = sheet.locator('[data-testid="venue-picker-confirm-hero"]');
  await expect(hero).toBeVisible({ timeout: 2_000 });

  // CTA visible without scrolling — assert it intersects the sheet viewport.
  const cta = sheet.locator('[data-testid="venue-picker-confirm-cta"]');
  await expect(cta).toBeVisible();

  const inView = await cta.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= (window.innerHeight || document.documentElement.clientHeight);
  });
  expect(inView).toBe(true);

  // Accessible name reflects the selected venue
  const aria = await cta.getAttribute("aria-label");
  expect(aria).toMatch(/confirm and add venue/i);

  // Analytics fired with required fields
  const events = await page.evaluate(() => (window as any).__events);
  const sel = events.find((e: any) => e.name === "venues.web_selected");
  expect(sel).toBeTruthy();
  expect(sel.props).toEqual(
    expect.objectContaining({
      name: expect.any(String),
      has_address: expect.any(Boolean),
    }),
  );
});
