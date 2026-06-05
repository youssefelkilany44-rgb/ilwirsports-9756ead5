/**
 * Gatekeeper E2E: Drop-pin sticky Continue CTA + selected location card.
 *
 *   1. The sticky Continue CTA stays in the viewport after scrolling.
 *   2. Moving the crosshair (clicking the map) updates the selected
 *      location card with coordinates.
 *
 * Skips cleanly when /sessions/new/pin is auth-gated.
 */
import { test, expect, type Page } from "@playwright/test";

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, `Auth required for ${path}`);
  }
}

test("sticky Continue CTA stays visible after scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await gotoOrSkip(page, "/sessions/new/pin");
  const cta = page.getByTestId("venue-pin-confirm");
  await expect(cta).toBeVisible({ timeout: 10_000 });

  // Scroll the document — sticky bottom bar must remain on screen.
  await page.mouse.wheel(0, 1200);
  await page.waitForTimeout(200);
  await expect(cta).toBeInViewport();
});

test("selected location card updates when crosshair moves", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await gotoOrSkip(page, "/sessions/new/pin");

  const map = page.locator(".leaflet-container");
  await expect(map).toBeVisible({ timeout: 10_000 });

  const card = page.getByTestId("venue-pin-selected-card");
  await expect(card).toBeVisible();

  const box = await map.boundingBox();
  test.skip(!box, "Map has no bounding box");
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);

  const coords = page.getByTestId("venue-pin-coords");
  await expect(coords).toBeVisible({ timeout: 5_000 });
  await expect(coords).toHaveText(/-?\d+\.\d{5},\s*-?\d+\.\d{5}/);
});
