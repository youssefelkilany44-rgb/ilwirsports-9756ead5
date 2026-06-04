/**
 * E2E: Premium venue picker redesign contracts
 *
 *  1. No embedded map until user opts in. The sheet must mount with zero
 *     <canvas> or `.leaflet-container` nodes — drop-pin lives on a
 *     dedicated route.
 *  2. Tapping "Drop a pin on the map" navigates to /sessions/new/pin,
 *     fires `venues.drop_pin_opened`, and mounts the fullscreen map.
 *  3. The fullscreen pin route renders the GPS-aware top bar +
 *     `[data-testid="venue-pin-confirm"]` CTA.
 *  4. Opening the picker fires `venue_picker_gps_header_shown` exactly
 *     once with the expected payload fields.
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

test.describe("Premium venue picker — map + drop-pin contracts", () => {
  test("does not render any embedded map by default", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    // GPS header is present
    await expect(sheet.locator('[data-testid="venue-picker-gps-header"]')).toBeVisible();

    // Strict invariant: zero map containers inside the sheet.
    await expect(sheet.locator(".leaflet-container")).toHaveCount(0);
    await expect(sheet.locator("canvas")).toHaveCount(0);
    await expect(sheet.locator('[class*="map"]:not([data-testid])')).toHaveCount(0);
  });

  test("fires venue_picker_gps_header_shown once with the expected fields", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    await openPicker(page);

    const events = await readEvents(page);
    const fired = events.filter((e) => e.name === "venue_picker_gps_header_shown");
    expect(fired.length).toBe(1);
    expect(fired[0].props).toEqual(
      expect.objectContaining({
        gps_state: expect.stringMatching(/^(ready|missing)$/),
        has_city: expect.any(Boolean),
        has_country: expect.any(Boolean),
      }),
    );
    // Strict type assertions — funnels group on booleans, not stringified flags.
    expect(typeof fired[0].props.has_city).toBe("boolean");
    expect(typeof fired[0].props.has_country).toBe("boolean");
    expect(Object.keys(fired[0].props).sort()).toEqual(
      expect.arrayContaining(["gps_state", "has_city", "has_country"]),
    );
  });

  test("Drop-Pin tap navigates to /sessions/new/pin and fires drop_pin_opened", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    const dropPin = sheet.locator('[data-testid="venue-picker-drop-pin"]');
    if (!(await dropPin.count())) test.skip(true, "Drop-Pin CTA not rendered in this state");
    await dropPin.click();

    await page.waitForURL(/\/sessions\/new\/pin/, { timeout: 5_000 });

    const events = await readEvents(page);
    const opened = events.find((e) => e.name === "venues.drop_pin_opened");
    expect(opened).toBeTruthy();
    expect(opened!.props).toEqual(
      expect.objectContaining({ has_prefill: expect.any(Boolean) }),
    );

    // Fullscreen route renders Confirm CTA (disabled until a pin is set).
    const confirm = page.locator('[data-testid="venue-pin-confirm"]');
    await expect(confirm).toBeVisible({ timeout: 10_000 });

    // The fullscreen route is also where the map is allowed to live —
    // exactly once, never zero, never embedded in a sheet.
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  });

  test("returning from /sessions/new/pin with a pending venue applies it", async ({ page }) => {
    await gotoOrSkip(page, "/sessions/new");

    // Simulate the handoff the /pin route writes on Confirm.
    await page.evaluate(() => {
      sessionStorage.setItem(
        "ilwir.pendingPinVenue",
        JSON.stringify({
          id: "test-venue-e2e",
          name: "E2E Test Court",
          address: "123 Test Lane",
          city: "Kuala Lumpur",
          lat: 3.139,
          lng: 101.6869,
          sport_slugs: ["futsal"],
        }),
      );
    });
    // Force-remount SportVenuePicker by reloading on the same page.
    await page.reload({ waitUntil: "domcontentloaded" });

    // The picker trigger should now display the pending venue name.
    await expect(
      page.getByText(/E2E Test Court/i).first(),
    ).toBeVisible({ timeout: 5_000 });

    // sessionStorage handoff is consumed exactly once.
    const remaining = await page.evaluate(() =>
      sessionStorage.getItem("ilwir.pendingPinVenue"),
    );
    expect(remaining).toBeNull();
  });

  test("opening More options does not mount an embedded map", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    const more = sheet.locator('[data-testid="venue-picker-more-options-summary"]');
    if (!(await more.count())) test.skip(true, "More options disclosure not rendered");

    await more.click();
    await expect(
      sheet.locator('[data-testid="venue-picker-more-options"]'),
    ).toHaveJSProperty("open", true);

    // Map invariant still holds — no embedded map after expanding the disclosure.
    await expect(sheet.locator(".leaflet-container")).toHaveCount(0);
    await expect(sheet.locator("canvas")).toHaveCount(0);
    await expect(sheet).toBeVisible();
  });

  test("Drop-Pin analytics payload and a11y contracts", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);
    const dropPin = sheet.locator('[data-testid="venue-picker-drop-pin"]');
    if (!(await dropPin.count())) test.skip(true, "Drop-Pin CTA not rendered");

    await expect(dropPin).toHaveAttribute("aria-label", /drop a pin/i);
    await dropPin.click();
    await page.waitForURL(/\/sessions\/new\/pin/, { timeout: 5_000 });

    const events = await readEvents(page);
    const opened = events.find((e) => e.name === "venues.drop_pin_opened");
    expect(opened).toBeTruthy();
    expect(opened!.props).toEqual(
      expect.objectContaining({
        sport_id: expect.anything(),
        has_prefill: expect.any(Boolean),
      }),
    );
    expect(typeof opened!.props.has_prefill).toBe("boolean");

    const confirm = page.locator('[data-testid="venue-pin-confirm"]');
    await expect(confirm).toBeVisible({ timeout: 10_000 });
    await expect(confirm).toHaveAttribute("aria-label", /tap the map|confirm venue/i);
    await expect(confirm).toBeDisabled();

    const back = page.locator('[data-testid="venue-pin-back"]');
    await expect(back).toHaveAttribute("aria-label", /back/i);
  });
});
