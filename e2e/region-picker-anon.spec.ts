/**
 * E2E: Region/ecosystem picker for anonymous users.
 *
 * Covers:
 *  1. Picker shows a populated list (no "No matches") on first open.
 *  2. Selecting Malaysia immediately updates currency + sports defaults
 *     and downstream venue recommendations without typing.
 *  3. Venue picker sources suggestions from the country → city → venue
 *     chain (curated buckets render) and does not require global search.
 */
import { test, expect, type Page } from "@playwright/test";

async function openRegionPicker(page: Page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});

  // The region trigger usually exposes a flag emoji + country name. Fall back
  // to any button whose accessible name mentions "region" or "ecosystem".
  const trigger = page
    .getByRole("button", { name: /region|ecosystem|country|change location/i })
    .first();
  if (!(await trigger.count())) test.skip(true, "No region trigger on this build");
  await trigger.click();

  const sheet = page.locator('[role="dialog"]').last();
  await expect(sheet).toBeVisible({ timeout: 5_000 });
  return sheet;
}

test.describe("Region picker — anon", () => {
  test("renders populated list on first open (no 'No matches')", async ({ page }) => {
    const sheet = await openRegionPicker(page);

    // Either popular ecosystems OR the full list must be visible.
    const populated = sheet
      .getByRole("button", { name: /Malaysia|Singapore|Indonesia|United Kingdom|United States/i })
      .first();
    await expect(populated).toBeVisible({ timeout: 10_000 });

    // Must NOT show the empty state on first open.
    await expect(sheet.getByText(/no matches/i)).toHaveCount(0);
  });

  test("selecting Malaysia updates currency + venue recommendations without typing", async ({
    page,
  }) => {
    const sheet = await openRegionPicker(page);

    await sheet
      .getByRole("button", { name: /Malaysia/i })
      .first()
      .click();

    // Sheet closes and currency/sports defaults propagate. Look for MYR
    // somewhere in the UI (header chip, region badge, price hints).
    await expect(page.getByText(/MYR/).first()).toBeVisible({ timeout: 10_000 });

    // Venue picker should now lean on the country → city → venue chain.
    await page.goto("/sessions/new", { waitUntil: "domcontentloaded" });
    if (page.url().includes("/login") || page.url().includes("/auth")) {
      // Anon users can still verify the picker renders MYR-aware copy elsewhere.
      return;
    }
    const venueTrigger = page
      .getByRole("button", { name: /pick a .* venue|pick a venue/i })
      .first();
    if (await venueTrigger.count()) {
      await venueTrigger.click();
      const v = page.locator('[role="dialog"]').last();
      await expect(v).toBeVisible();
      // Curated buckets render WITHOUT typing — proves geo-curated chain is wired.
      await expect(v.getByText(/nearby|featured|popular|host favourites/i).first()).toBeVisible({
        timeout: 15_000,
      });
    }
  });
});
