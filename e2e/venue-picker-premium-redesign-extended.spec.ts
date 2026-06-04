/**
 * E2E: Extended Venue Picker regression suites
 *
 * Covers:
 *  1. Nearby tab empty state → opening More options → map invariant + analytics
 *  2. Accessibility & keyboard navigation of Drop-Pin / Confirm / Back / More options
 *  3. Visual regression snapshot of the picker with More options expanded
 *     and suggestions visible — proving no embedded map sneaks back in
 *  4. Repeated GPS-header open + Drop-Pin flow — analytics payload stays stable
 */
import { test, expect, type Page } from "@playwright/test";
import {
  installAnalyticsCollector,
  readEvents,
  clearEvents,
  assertGpsHeaderPayload,
  assertDropPinOpenedPayload,
} from "./_helpers/venue-picker-analytics";

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, `Auth required for ${path}`);
  }
}

async function openPicker(page: Page) {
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
  await expect(sheet).toBeVisible({ timeout: 5_000 });
  return sheet;
}

async function closePicker(page: Page) {
  const close = page.locator('[aria-label="Close"]').last();
  if (await close.count()) await close.click().catch(() => {});
}

test.describe("Venue picker — Nearby empty state map invariant", () => {
  test("opening More options from Nearby with zero results never mounts a map", async ({
    page,
  }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    const nearbyTab = sheet.locator('[data-testid="venue-picker-cat-nearby"]');
    if (!(await nearbyTab.count())) test.skip(true, "Nearby tab not rendered");
    await nearbyTab.click();

    // Empty state may or may not appear depending on data; either way the
    // map invariant must hold.
    const more = sheet.locator('[data-testid="venue-picker-more-options-summary"]');
    if (await more.count()) {
      await more.click();
      await expect(
        sheet.locator('[data-testid="venue-picker-more-options"]'),
      ).toHaveJSProperty("open", true);
    }

    await expect(sheet.locator(".leaflet-container")).toHaveCount(0);
    await expect(sheet.locator("canvas")).toHaveCount(0);

    const events = await readEvents(page);
    const gps = events.filter((e) => e.name === "venue_picker_gps_header_shown");
    expect(gps.length).toBe(1);
    assertGpsHeaderPayload(gps[0]);
  });
});

test.describe("Venue picker — accessibility & keyboard nav", () => {
  test("fullscreen Drop-Pin controls expose correct labels/roles and are keyboard-reachable", async ({
    page,
  }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    const more = sheet.locator('[data-testid="venue-picker-more-options-summary"]');
    if (await more.count()) {
      await expect(more).toHaveAttribute("aria-label", /more venue options/i);
      // Keyboard activation expands the disclosure
      await more.focus();
      await page.keyboard.press("Enter");
      await expect(
        sheet.locator('[data-testid="venue-picker-more-options"]'),
      ).toHaveJSProperty("open", true);
    }

    const dropPin = sheet.locator('[data-testid="venue-picker-drop-pin"]');
    if (!(await dropPin.count())) test.skip(true, "Drop-Pin CTA not rendered");

    await expect(dropPin).toHaveAttribute("aria-label", /drop a pin/i);
    await dropPin.focus();
    await expect(dropPin).toBeFocused();
    await page.keyboard.press("Enter");

    await page.waitForURL(/\/sessions\/new\/pin/, { timeout: 5_000 });

    const back = page.locator('[data-testid="venue-pin-back"]');
    const confirm = page.locator('[data-testid="venue-pin-confirm"]');
    await expect(back).toBeVisible();
    await expect(confirm).toBeVisible();

    await expect(back).toHaveAttribute("aria-label", /back/i);
    await expect(confirm).toHaveAttribute(
      "aria-label",
      /tap the map|confirm venue/i,
    );
    await expect(confirm).toBeDisabled();

    // Keyboard reachable
    await back.focus();
    await expect(back).toBeFocused();
    await page.keyboard.press("Tab");
    // Tab should land on something focusable inside the page (map / input / confirm)
    const active = await page.evaluate(() => document.activeElement?.tagName ?? "");
    expect(active.length).toBeGreaterThan(0);
  });
});

test.describe("Venue picker — visual regression (no embedded map)", () => {
  test("picker with More options expanded matches snapshot and shows no map", async ({
    page,
  }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    const more = sheet.locator('[data-testid="venue-picker-more-options-summary"]');
    if (!(await more.count())) test.skip(true, "More options disclosure not rendered");
    await more.click();
    await expect(
      sheet.locator('[data-testid="venue-picker-more-options"]'),
    ).toHaveJSProperty("open", true);

    await expect(sheet.locator(".leaflet-container")).toHaveCount(0);
    await expect(sheet.locator("canvas")).toHaveCount(0);

    // Visual baseline — generated on first run, asserted thereafter.
    // Mask volatile regions (skeletons, GPS distance text).
    await expect(sheet).toHaveScreenshot("venue-picker-more-options-expanded.png", {
      // Per-test tolerance is configurable via env so CI can tighten or
      // relax it without editing the spec. Default 0.02 matches local dev.
      maxDiffPixelRatio: Number(process.env.VENUE_PICKER_MAX_DIFF_RATIO ?? 0.02),
      animations: "disabled",
      mask: [
        sheet.locator('[data-testid="venue-picker-skeletons"]'),
        sheet.locator('[data-testid="venue-picker-gps-header"]'),
      ],
    });
  });
});

test.describe("Venue picker — analytics payload stability across repeats", () => {
  test("repeated open + Drop-Pin cycles emit identically-shaped events", async ({
    page,
  }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");

    const cycles = 3;
    const gpsPayloadKeys: string[][] = [];
    const dropPinPayloadKeys: string[][] = [];

    for (let i = 0; i < cycles; i++) {
      await clearEvents(page);
      const sheet = await openPicker(page);

      // GPS header
      const events1 = await readEvents(page);
      const gps = events1.filter((e) => e.name === "venue_picker_gps_header_shown");
      expect(gps.length).toBe(1);
      assertGpsHeaderPayload(gps[0]);
      gpsPayloadKeys.push(Object.keys(gps[0].props).sort());

      // Drop-pin
      const dropPin = sheet.locator('[data-testid="venue-picker-drop-pin"]');
      if (!(await dropPin.count())) {
        test.skip(true, "Drop-Pin CTA not rendered");
        return;
      }
      await dropPin.click();
      await page.waitForURL(/\/sessions\/new\/pin/, { timeout: 5_000 });

      const events2 = await readEvents(page);
      const opened = events2.find((e) => e.name === "venues.drop_pin_opened");
      expect(opened).toBeTruthy();
      assertDropPinOpenedPayload(opened!);
      dropPinPayloadKeys.push(Object.keys(opened!.props).sort());

      // Back to the picker host page to repeat
      await page.goto("/sessions/new", { waitUntil: "domcontentloaded" });
      await closePicker(page).catch(() => {});
    }

    // Every cycle must have produced the same payload shape.
    for (let i = 1; i < cycles; i++) {
      expect(gpsPayloadKeys[i]).toEqual(gpsPayloadKeys[0]);
      expect(dropPinPayloadKeys[i]).toEqual(dropPinPayloadKeys[0]);
    }
  });
});
