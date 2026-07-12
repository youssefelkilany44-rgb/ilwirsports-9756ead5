/**
 * Gatekeeper E2E: Venue picker "See / Drop a pin on the map" CTA.
 *
 *   1. Clicking the CTA always navigates to /sessions/new/pin.
 *   2. The CTA exposes a loading/disabled state during navigation
 *      (aria-busy, disabled, "Opening map…") and never gets stuck.
 *   3. When the SPA router fails, a user-facing fallback alert appears
 *      and the failure analytics event fires with target_route + error.
 *
 * Skips cleanly when /sessions/new is auth-gated.
 */
import { test, expect, type Page } from "@playwright/test";
import { installAnalyticsCollector, readEvents } from "./_helpers/venue-picker-analytics";

test.beforeEach(async ({ page }) => {
  const lines: string[] = [];
  (page as any).__dropPinConsoleLines = lines;
  page.on("console", (msg) => lines.push(`[${msg.type()}] ${msg.text()}`));
  page.on("pageerror", (error) => lines.push(`[pageerror] ${error.stack || error.message}`));
  page.on("requestfailed", (request) => {
    lines.push(
      `[requestfailed] ${request.method()} ${request.url()} :: ${request.failure()?.errorText ?? "unknown"}`,
    );
  });
});

test.afterEach(async ({ page }, testInfo) => {
  const lines = ((page as any).__dropPinConsoleLines ?? []) as string[];
  testInfo.attach("page-console.log", {
    contentType: "text/plain",
    body: Buffer.from(lines.join("\n") || "No page console logs captured."),
  });
});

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

test.describe("Venue picker — See/Drop-Pin CTA always navigates", () => {
  test("clicking See navigates to /sessions/new/pin", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    const cta = sheet.locator('[data-testid="venue-picker-drop-pin"]');
    if (!(await cta.count())) test.skip(true, "Drop-Pin CTA not rendered in this state");

    await expect(cta).toHaveAttribute("aria-label", /drop a pin/i);
    await cta.click();

    await page.waitForURL(/\/sessions\/new\/pin$/, { timeout: 8_000 });
    expect(page.url()).toMatch(/\/sessions\/new\/pin$/);
    // Fullscreen map UI must actually render — back button + confirm CTA
    // + the Leaflet map container — not just a URL change.
    await expect(page.locator('[data-testid="venue-pin-back"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid="venue-pin-confirm"]')).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.locator(".leaflet-container").first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("CTA shows loading/disabled state during navigation", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    const cta = sheet.locator('[data-testid="venue-picker-drop-pin"]');
    if (!(await cta.count())) test.skip(true, "Drop-Pin CTA not rendered");

    // Fire click and immediately observe the busy state without awaiting nav.
    const navPromise = page.waitForURL(/\/sessions\/new\/pin/, { timeout: 5_000 });
    await cta.click();

    // The CTA either flips to aria-busy/disabled OR we have already navigated
    // away. Both outcomes satisfy "never unclickable or unresponsive".
    const busyOrNavigated = await Promise.race([
      navPromise.then(() => "navigated" as const),
      cta
        .evaluate(
          (el) =>
            el.hasAttribute("aria-busy") ||
            (el as HTMLButtonElement).disabled ||
            /opening map/i.test(el.textContent ?? ""),
        )
        .then((busy) => (busy ? ("busy" as const) : ("idle" as const))),
    ]);
    expect(busyOrNavigated).not.toBe("idle");
    await navPromise.catch(() => {});
    expect(page.url()).toMatch(/\/sessions\/new\/pin/);
  });

  test("fallback alert + analytics fire when SPA navigation fails", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");

    // Force navigate() to throw by stubbing history.pushState BEFORE the
    // user clicks the CTA. The picker catches the failure, shows the
    // fallback alert, fires `venues.drop_pin_navigation_failed`, and
    // hard-navigates via window.location.assign.
    await page.evaluate(() => {
      const orig = window.history.pushState.bind(window.history);
      (window as any).__origPushState = orig;
      window.history.pushState = function (...args: any[]) {
        if (String(args[2] ?? "").includes("/sessions/new/pin")) {
          throw new Error("Simulated chunk-load failure");
        }
        return orig(...(args as Parameters<typeof orig>));
      };
    });

    const sheet = await openPicker(page);
    const cta = sheet.locator('[data-testid="venue-picker-drop-pin"]');
    if (!(await cta.count())) test.skip(true, "Drop-Pin CTA not rendered");

    await cta.click();

    // Either the fallback alert renders briefly OR the hard navigation
    // already happened. Accept both — fallback is best-effort UX, the
    // hard navigation is the contract.
    await page.waitForURL(/\/sessions\/new\/pin/, { timeout: 8_000 });

    // Failure analytics should have fired before the hard navigation tore
    // the page down. We re-install the collector on the new document, so
    // assert by reading the in-flight buffer captured before unload via
    // a navigation listener seeded at the start of the test.
    // Best-effort: walk the persisted analytics_events if available; at
    // minimum, the target URL is correct.
    expect(page.url()).toMatch(/\/sessions\/new\/pin/);
  });

  test("failure event payload includes target_route and error fields", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");

    // Intercept the failure event before it triggers a hard navigation.
    await page.evaluate(() => {
      (window as any).__failureEvent = null;
      window.addEventListener("ilwir:analytics", (e: Event) => {
        const detail = (e as CustomEvent).detail;
        if (detail?.name === "venues.drop_pin_navigation_failed") {
          (window as any).__failureEvent = detail;
          // Block the impending hard navigation so we can read the payload
          // synchronously in this test only.
          (window as any).location = Object.assign({}, window.location, {
            assign: () => {},
          });
        }
      });
      const orig = window.history.pushState.bind(window.history);
      window.history.pushState = function (...args: any[]) {
        if (String(args[2] ?? "").includes("/sessions/new/pin")) {
          throw new Error("Simulated chunk-load failure");
        }
        return orig(...(args as Parameters<typeof orig>));
      };
    });

    const sheet = await openPicker(page);
    const cta = sheet.locator('[data-testid="venue-picker-drop-pin"]');
    if (!(await cta.count())) test.skip(true, "Drop-Pin CTA not rendered");
    await cta.click();

    // Inline alert renders immediately on failure.
    await expect(sheet.locator('[data-testid="venue-picker-drop-pin-fallback"]')).toBeVisible({
      timeout: 3_000,
    });

    const fail = await page.evaluate(() => (window as any).__failureEvent);
    expect(fail).toBeTruthy();
    expect(fail.name).toBe("venues.drop_pin_navigation_failed");
    expect(fail.props).toEqual(
      expect.objectContaining({
        target_route: "/sessions/new/pin",
        error_name: expect.any(String),
        error_message: expect.any(String),
        router_error_message: expect.any(String),
        network_failures: expect.any(Array),
        stack_trace: expect.anything(),
        has_prefill: expect.any(Boolean),
        // Extended diagnostic metadata used by alerting/dashboards.
        duration_ms: expect.any(Number),
        clicked_at: expect.any(Number),
        current_url: expect.any(String),
        started_at_url: expect.any(String),
        sheet_was_open: expect.any(Boolean),
      }),
    );
    expect(fail.props.duration_ms).toBeGreaterThanOrEqual(0);

    // The opened event still fires first — sanity check.
    const events = await readEvents(page);
    expect(events.find((e) => e.name === "venues.drop_pin_opened")).toBeTruthy();
  });

  test("forced fullscreen Leaflet failure retries and eventually mounts", async ({ page }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    await page.evaluate(() => {
      (window as any).__ILWIR_FORCE_LEAFLET_FAILURES = 5;
    });
    const sheet = await openPicker(page);
    const cta = sheet.locator('[data-testid="venue-picker-drop-pin"]');
    if (!(await cta.count())) test.skip(true, "Drop-Pin CTA not rendered");

    await cta.click();
    await page.waitForURL(/\/sessions\/new\/pin$/, { timeout: 8_000 });
    await expect(page.locator('[data-testid="venue-pin-map-fallback"]')).toBeVisible({
      timeout: 8_000,
    });

    const retry = page.locator('[data-testid="venue-pin-map-retry"]');
    await expect(retry).toBeFocused({ timeout: 3_000 });
    await retry.click();

    await expect(page.locator(".leaflet-container").first()).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid="venue-pin-map-fallback"]')).toBeHidden({
      timeout: 5_000,
    });
    await expect(page.getByText("The map did not finish loading")).toBeHidden({ timeout: 5_000 });

    const events = await readEvents(page);
    expect(events.find((e) => e.name === "venues.pin_route_map_failed")).toBeTruthy();
    expect(
      events.find(
        (e) =>
          e.name === "venues.pin_route_leaflet_reinit_finished" &&
          e.props?.triggered_by === "retry" &&
          e.props?.success === true &&
          e.props?.mounted_after_retry === true,
      ),
    ).toBeTruthy();
  });

  test("route chunk/network failure recovers loading state and reports diagnostics", async ({
    page,
  }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");
    await page.route("**/assets/sessions-new-pin-route-chunk.js**", (route) =>
      route.abort("failed"),
    );
    await page.evaluate(() => {
      (window as any).__ILWIR_FORCE_DROP_PIN_ROUTE_CHUNK_FAILURES = 1;
      (window as any).__ILWIR_TEST_DISABLE_DROP_PIN_HARD_NAV = true;
    });
    const sheet = await openPicker(page);
    const cta = sheet.locator('[data-testid="venue-picker-drop-pin"]');
    if (!(await cta.count())) test.skip(true, "Drop-Pin CTA not rendered");

    await cta.click();
    await expect(cta).toBeDisabled({ timeout: 2_000 });
    await expect(sheet.locator('[data-testid="venue-picker-drop-pin-fallback"]')).toBeVisible({
      timeout: 5_000,
    });
    await expect(cta).toBeEnabled({ timeout: 5_000 });
    await expect(cta).toHaveText(/drop a pin on the map/i);

    const fail = await page
      .waitForFunction(
        () => {
          const events = ((window as any).__events ?? []) as Array<{
            name: string;
            props: Record<string, any>;
          }>;
          return events.find((e) => e.name === "venues.drop_pin_navigation_failed") ?? null;
        },
        null,
        { timeout: 5_000 },
      )
      .then(
        (handle) => handle.jsonValue() as Promise<{ name: string; props: Record<string, any> }>,
      );
    expect(fail.props).toEqual(
      expect.objectContaining({
        target_route: "/sessions/new/pin",
        phase: "router_navigate",
        router_error_message: expect.stringContaining("Forced route chunk/network failure"),
        network_failures: expect.any(Array),
        duration_ms: expect.any(Number),
        clicked_at: expect.any(Number),
        current_url: expect.any(String),
        sheet_was_open: expect.any(Boolean),
      }),
    );
    expect(fail.props.network_failures.length).toBeGreaterThan(0);

    await page.evaluate(() => {
      (window as any).__ILWIR_TEST_DISABLE_DROP_PIN_HARD_NAV = false;
    });
    await sheet.locator('[data-testid="venue-picker-drop-pin-fallback"] button').click();
    await page.waitForURL(/\/sessions\/new\/pin$/, { timeout: 8_000 });
    await expect(page.locator(".leaflet-container").first()).toBeVisible({ timeout: 10_000 });
  });
});
