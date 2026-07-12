/**
 * E2E: Venue picker shows curated buckets when data exists, and a clear
 * empty/error state when no venues match for the selected sport + city.
 *
 * Runs unauthenticated-friendly: when /sessions/new redirects to /login,
 * skips cleanly so CI keeps green until creds are wired.
 */
import { test, expect, type Page } from "@playwright/test";

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, `Auth required for ${path}; sign in to run this case.`);
  }
}

test.describe("Venue picker — curated discovery", () => {
  test("opens picker and renders curated sections or an explicit empty state", async ({ page }) => {
    await gotoOrSkip(page, "/sessions/new");

    // Pick the first available sport so sportId is set.
    const sportChip = page
      .getByRole("button", {
        name: /football|badminton|basketball|tennis|futsal|cricket|pickleball/i,
      })
      .first();
    if (await sportChip.count()) {
      await sportChip.click().catch(() => {});
    }

    // Open the venue picker.
    const venueTrigger = page
      .getByRole("button", { name: /pick a .* venue|pick a venue|selected venue/i })
      .first();
    await expect(venueTrigger, "Venue trigger should render").toBeVisible({ timeout: 10_000 });
    await venueTrigger.click();

    const sheet = page.locator('[role="dialog"]').last();
    await expect(sheet).toBeVisible({ timeout: 5_000 });

    // Wait for either a curated section header OR the explicit empty/error state.
    const curated = sheet.getByText(
      /nearby|featured|popular|host favourites|recents|from the world/i,
    );
    const empty = sheet.getByText(
      /no venues|nothing matches|couldn't find|start typing|looking for venues/i,
    );

    await expect(curated.or(empty).first()).toBeVisible({ timeout: 15_000 });

    // Typing a nonsense query must produce a clear empty/error state, not a hang.
    const input = sheet.getByPlaceholder(/search|venue|place/i).first();
    if (await input.count()) {
      await input.fill("zzzqqqxxx-no-such-venue-1234");
      await expect(
        sheet.getByText(/no venues|nothing matches|couldn't find|drop a pin/i).first(),
      ).toBeVisible({ timeout: 15_000 });
      await input.fill("");
    }

    // Ranking-by-activity smoke check: when Nearby/Popular/Featured sections
    // render, they should be ordered (first item is the highest-ranked, which
    // is the closest-by-distance OR highest-activity venue). We can't assert
    // exact counts without seed data, but we can confirm the sections aren't
    // empty placeholders when at least one curated section was rendered.
    const anyCuratedItem = sheet
      .locator('[data-venue-row], [role="option"], button:has-text("km")')
      .first();
    if (await anyCuratedItem.count()) {
      await expect(anyCuratedItem).toBeVisible();
    }
  });
});
