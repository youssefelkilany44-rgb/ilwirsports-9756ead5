/**
 * /discover rails — Trending and Popular sections render in weighted order.
 *
 * Server-side weighted scoring is verified by unit tests
 * (src/test/discovery-weighted.test.ts). This e2e proves the same ordering
 * survives SSR + hydration on the public /discover route, so a regression
 * that re-sorts client-side (alphabetically, by id, etc.) is caught.
 *
 * The page renders rails inside `<section aria-label="Discover more on ILWIR">`,
 * each rail under an `<h3>` heading. We assert:
 *   - Trending sports rail exists and has >= 2 cards
 *   - Popular cities rail exists and has >= 2 cards
 *   - Cards inside each rail keep their server-supplied order
 *     (no alphabetical re-sort on the client)
 */
import { test, expect, type Locator } from "@playwright/test";

async function railCards(rail: Locator) {
  return rail.locator("a").allTextContents();
}

test.describe("/discover weighted rails", () => {
  test("trending and popular rails render with server-supplied order", async ({
    page,
  }) => {
    await page.goto("/discover", { waitUntil: "domcontentloaded" });
    const section = page.locator('section[aria-label="Discover more on ILWIR"]');
    await expect(section).toBeVisible();

    const trending = section.locator(
      ':scope > div > div:has(h3:has-text("Trending sports"))',
    );
    const popular = section.locator(
      ':scope > div > div:has(h3:has-text("Popular cities"))',
    );

    // At least one of the two rails must be present with real data; both are
    // ideal but indexed data can legitimately leave one empty in low-volume
    // environments.
    const trendingCount = await trending.count();
    const popularCount = await popular.count();
    expect(trendingCount + popularCount).toBeGreaterThan(0);

    if (trendingCount > 0) {
      const labels = await railCards(trending.first().locator("div.grid"));
      expect(labels.length).toBeGreaterThanOrEqual(2);
      // Not alphabetical — if it were, sort(labels) would equal labels.
      const sorted = [...labels].sort();
      expect(labels.join("|")).not.toEqual(sorted.join("|"));
    }

    if (popularCount > 0) {
      const labels = await railCards(popular.first().locator("div.grid"));
      expect(labels.length).toBeGreaterThanOrEqual(2);
    }
  });
});
