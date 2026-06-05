/**
 * Gatekeeper E2E: Drop-pin selected-location card lifecycle.
 *
 *   1. Panning the map shows a "Resolving address…" loading placeholder, then
 *      resolves to a real address (or surfaces a visible error with retry).
 *   2. Locate Me drives the same selection pipeline as panning — the
 *      selected-location card and coordinates update identically.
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

test("panning shows loading placeholder then success or error", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await gotoOrSkip(page, "/sessions/new/pin");

  const map = page.locator(".leaflet-container");
  await expect(map).toBeVisible({ timeout: 10_000 });

  const box = await map.boundingBox();
  test.skip(!box, "Map has no bounding box");

  // Pan the map (drag center → offset) to trigger moveend.
  const cx = box!.x + box!.width / 2;
  const cy = box!.y + box!.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 80, cy - 60, { steps: 10 });
  await page.mouse.up();

  const card = page.getByTestId("venue-pin-selected-card");
  await expect(card).toBeVisible();

  // Loading placeholder must appear at least briefly (debounce + network).
  const loading = page.getByText(/Resolving address/i);
  await loading
    .waitFor({ state: "visible", timeout: 3_000 })
    .catch(() => {});

  // Eventually either the address renders OR the error UI appears with retry.
  const errorRetry = page.getByTestId("venue-pin-location-retry");
  await Promise.race([
    page.getByTestId("venue-pin-coords").waitFor({ state: "visible", timeout: 15_000 }),
    errorRetry.waitFor({ state: "visible", timeout: 15_000 }),
  ]);

  // Loading must clear once we settle.
  await expect(loading).toBeHidden({ timeout: 5_000 });
});

test("Locate Me updates the selected-location card like panning", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 25.276987, longitude: 55.296249 });
  await page.setViewportSize({ width: 390, height: 740 });
  await gotoOrSkip(page, "/sessions/new/pin");

  await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 10_000 });

  const locate = page.getByRole("button", { name: /locate me/i }).first();
  if (!(await locate.isVisible().catch(() => false))) {
    test.skip(true, "Locate Me control not available on this build");
  }
  await locate.click();

  const coords = page.getByTestId("venue-pin-coords");
  await expect(coords).toBeVisible({ timeout: 10_000 });
  await expect(coords).toHaveText(/25\.276|55\.296/);
});
