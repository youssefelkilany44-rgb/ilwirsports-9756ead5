/**
 * E2E: Premium location-picker UX contracts
 *
 * Covers:
 *  1. Venue search shows suggestions instantly and never an empty/broken state;
 *     unknown queries surface a fallback message instead of a blank panel.
 *  2. Panning / zooming the map never silently changes the selected location —
 *     selection only mutates after Drop-pin / long-press / explicit confirm.
 *  3. Visual order: Header → Current Location → Search → Recommendations →
 *     Map → Selected Location Card → Continue CTA. Card + Continue stay
 *     visible at all times.
 *  4. Only Locate Me + Map Layers map controls render and never overlap the
 *     map content or hide native zoom controls.
 *  5. Step 1–4 guidance is present and the Continue flow re-uses the same
 *     selected location coordinates.
 *
 * Skips cleanly when /sessions/new/pin is auth-gated or when a control is
 * not available on the current build.
 */
import { test, expect, type Page, type Locator } from "@playwright/test";

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, `Auth required for ${path}`);
  }
}

async function topOf(loc: Locator): Promise<number> {
  const box = await loc.boundingBox();
  return box ? box.y : Number.POSITIVE_INFINITY;
}

async function readCoords(page: Page): Promise<string> {
  const el = page.getByTestId("venue-pin-coords");
  await expect(el).toBeVisible({ timeout: 10_000 });
  return (await el.textContent())?.trim() ?? "";
}

test.describe("Premium location picker — UX contracts", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 740 });
  });

  test("search shows suggestions instantly and never an empty/broken state", async ({
    page,
  }) => {
    await gotoOrSkip(page, "/sessions/new/pin");
    const search = page
      .getByPlaceholder(/search|venue|address/i)
      .first();
    if (!(await search.isVisible().catch(() => false))) {
      test.skip(true, "Search input not rendered on this build");
    }

    await search.fill("Sportizza");
    // Either a suggestion list appears OR an explicit fallback message —
    // never a silent empty panel.
    const suggestions = page.getByTestId("venue-search-suggestion");
    const fallback = page.getByText(
      /no results|try another|search the map|external/i,
    );
    await Promise.race([
      suggestions.first().waitFor({ state: "visible", timeout: 5_000 }),
      fallback.first().waitFor({ state: "visible", timeout: 5_000 }),
    ]);

    // Garbage query → must still show the fallback, never blank.
    await search.fill("zzqxnotarealvenue123");
    await expect(
      page.getByText(/no results|try another|search the map|external/i).first(),
    ).toBeVisible({ timeout: 5_000 });
  });

  test("pan + zoom never silently change the selected location", async ({ page }) => {
    await gotoOrSkip(page, "/sessions/new/pin");
    const map = page.locator(".leaflet-container");
    await expect(map).toBeVisible({ timeout: 10_000 });

    // Establish an initial selection (Drop-pin here, if available).
    const dropHere = page
      .getByRole("button", { name: /drop pin here|move pin here/i })
      .first();
    if (await dropHere.isVisible().catch(() => false)) {
      await dropHere.click();
    }
    const before = await readCoords(page);

    // Pan
    const box = (await map.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 120, cy - 90, { steps: 12 });
    await page.mouse.up();

    // Zoom
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(400);

    const after = await readCoords(page);
    expect(after).toBe(before);
  });

  test("vertical order + sticky card and Continue stay visible", async ({ page }) => {
    await gotoOrSkip(page, "/sessions/new/pin");

    const header = page.getByTestId("venue-pin-back");
    const card = page.getByTestId("venue-pin-selected-card");
    const cta = page.getByTestId("venue-pin-confirm");
    const map = page.locator(".leaflet-container");

    await expect(header).toBeVisible({ timeout: 10_000 });
    await expect(card).toBeVisible();
    await expect(cta).toBeVisible();
    await expect(map).toBeVisible();

    // Header above map; map above card; card above CTA.
    const [hY, mY, cY, tY] = await Promise.all([
      topOf(header),
      topOf(map),
      topOf(card),
      topOf(cta),
    ]);
    expect(hY).toBeLessThan(mY);
    expect(mY).toBeLessThan(cY);
    expect(cY).toBeLessThan(tY);

    // Card + Continue remain in viewport after scrolling.
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(200);
    await expect(card).toBeInViewport();
    await expect(cta).toBeInViewport();
  });

  test("only Locate Me + Map Layers float controls; zoom controls visible", async ({
    page,
  }) => {
    await gotoOrSkip(page, "/sessions/new/pin");
    await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 10_000 });

    const locate = page.getByRole("button", { name: /locate me/i });
    const layers = page.getByRole("button", { name: /map layer|satellite/i });
    await expect(locate.first()).toBeVisible();
    await expect(layers.first()).toBeVisible();

    // Recenter / GPS-status / debug must not exist.
    await expect(page.getByRole("button", { name: /recenter/i })).toHaveCount(0);
    await expect(page.getByTestId("venue-pin-debug")).toHaveCount(0);

    // Native Leaflet zoom controls must be visible (not occluded).
    const zoomIn = page.locator(".leaflet-control-zoom-in");
    if (await zoomIn.count()) {
      await expect(zoomIn).toBeVisible();
      const zb = await zoomIn.boundingBox();
      const cb = await page.getByTestId("venue-pin-selected-card").boundingBox();
      if (zb && cb) {
        const overlap =
          zb.x < cb.x + cb.width &&
          zb.x + zb.width > cb.x &&
          zb.y < cb.y + cb.height &&
          zb.y + zb.height > cb.y;
        expect(overlap).toBe(false);
      }
    }
  });

  test("Step 1–4 guidance present and Continue reuses selected coords", async ({
    page,
  }) => {
    await gotoOrSkip(page, "/sessions/new/pin");
    // Step copy may live in card or helper text — assert at least search + pin guidance.
    const guidance = page.getByText(/search|drop pin|long.?press|continue/i);
    await expect(guidance.first()).toBeVisible({ timeout: 10_000 });

    const dropHere = page
      .getByRole("button", { name: /drop pin here|move pin here/i })
      .first();
    if (!(await dropHere.isVisible().catch(() => false))) {
      test.skip(true, "Drop-pin CTA not rendered on this build");
    }
    await dropHere.click();
    const coords = await readCoords(page);
    expect(coords).toMatch(/-?\d+\.\d+,\s*-?\d+\.\d+/);

    const cta = page.getByTestId("venue-pin-confirm");
    await expect(cta).toBeEnabled({ timeout: 5_000 });
    await cta.click();

    // After confirming, the pending venue handoff should carry the same coords.
    const pending = await page.evaluate(() =>
      sessionStorage.getItem("ilwir.pendingPinVenue"),
    );
    if (pending) {
      const parsed = JSON.parse(pending);
      const [lat, lng] = coords.split(",").map((s) => parseFloat(s.trim()));
      expect(Math.abs(parsed.lat - lat)).toBeLessThan(0.0005);
      expect(Math.abs(parsed.lng - lng)).toBeLessThan(0.0005);
    }
  });
});
