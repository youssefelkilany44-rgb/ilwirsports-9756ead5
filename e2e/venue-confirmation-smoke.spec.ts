/**
 * Full-app smoke E2E for the venue confirmation journey.
 *
 * Walks the entire happy + recovery path:
 *   1. Open /sessions/new and open the venue picker
 *   2. Pick a web-search venue → confirmation step renders
 *   3. Similar Nearby renders (rail OR empty state with Keep searching)
 *   4. Force save failure → inline error + Retry surfaced (no toast)
 *   5. Retry button reattempts and stays accessible
 *
 * Asserts ZERO console.error messages and ZERO unexpected 4xx/5xx fetches
 * occur during the journey — covers the "automated console-error / failed
 * request check" requirement. Allowed: aborts we injected ourselves.
 */
import { test, expect, type Page, type ConsoleMessage, type Request } from "@playwright/test";

const ALLOWED_CONSOLE_SUBSTRINGS = [
  "Download the React DevTools",
  "[vite]",
  "DevTools failed to load",
  // Self-induced abort below — Playwright surfaces fetch failures as console errors.
  "addHostVenueFn",
  "Failed to fetch",
  "AbortError",
];

const ALLOWED_FAILED_URL_SUBSTRINGS = [
  "addHostVenueFn",
  "googletagmanager.com",
  "google-analytics.com",
  "/firebase-messaging-sw",
];

function trackPageHealth(page: Page) {
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (ALLOWED_CONSOLE_SUBSTRINGS.some((s) => text.includes(s))) return;
    consoleErrors.push(text.slice(0, 220));
  });

  page.on("response", (res) => {
    const status = res.status();
    if (status < 400) return;
    const url = res.url();
    if (ALLOWED_FAILED_URL_SUBSTRINGS.some((s) => url.includes(s))) return;
    failedRequests.push(`${status} ${url}`);
  });

  page.on("requestfailed", (req: Request) => {
    const url = req.url();
    if (ALLOWED_FAILED_URL_SUBSTRINGS.some((s) => url.includes(s))) return;
    failedRequests.push(`FAIL ${url} :: ${req.failure()?.errorText ?? ""}`);
  });

  return { consoleErrors, failedRequests };
}

async function openSessionsNewOrSkip(page: Page) {
  await page.goto("/sessions/new", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, "Sign-in required for /sessions/new in this preview");
  }
}

test.describe("Venue confirmation full-journey smoke", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test("confirm → retry → similar venues without console errors or stray 4xx", async ({ page }) => {
    const health = trackPageHealth(page);

    await openSessionsNewOrSkip(page);

    const sportChip = page
      .getByRole("button", {
        name: /football|badminton|basketball|tennis|futsal|cricket|pickleball/i,
      })
      .first();
    if (await sportChip.count()) await sportChip.click().catch(() => {});

    const pickTrigger = page
      .getByRole("button", { name: /pick a .* venue|pick a venue|selected venue/i })
      .first();
    await expect(pickTrigger).toBeVisible({ timeout: 10_000 });
    await pickTrigger.click();

    const sheet = page.locator('[role="dialog"]').last();
    await expect(sheet).toBeVisible();

    // Find a venue to confirm — search if no rows preloaded.
    let row = sheet.locator('[data-testid^="venue-picker-web-result"]').first();
    if (!(await row.count())) {
      const search = sheet.getByPlaceholder(/search|venue/i).first();
      if (await search.count()) {
        await search.fill("park");
        await page.waitForTimeout(1500);
      }
      row = sheet.locator('[data-testid^="venue-picker-web-result"]').first();
    }
    if (!(await row.count())) test.skip(true, "No web venue results available in preview");
    await row.click();

    // Confirmation hero renders.
    const hero = sheet.locator('[data-testid="venue-picker-confirm-hero"]');
    await expect(hero).toBeVisible({ timeout: 5_000 });

    // Similar nearby — either rail OR empty/limited state must be visible.
    const rail = sheet.locator('[data-testid="venue-picker-similar-nearby"]');
    const empty = sheet.locator('[data-testid="venue-picker-similar-empty"]');
    await expect(rail.or(empty)).toBeVisible({ timeout: 3_000 });

    // Force save failure to exercise the retry path.
    await page.route("**/_serverFn/**addHostVenueFn**", (r) => r.abort());
    await page.route("**/api/**addHostVenueFn**", (r) => r.abort());

    const cta = sheet.locator('[data-testid="venue-picker-confirm-cta"]');
    await expect(cta).toBeVisible();
    await cta.click();

    const err = sheet.locator('[data-testid="venue-picker-confirm-error"]');
    await expect(err).toBeVisible({ timeout: 5_000 });

    const retry = sheet.locator('[data-testid="venue-picker-confirm-retry"]');
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(err).toBeVisible();

    // No raw URL or coordinate text leaked into the hero.
    const heroText = (await hero.textContent()) ?? "";
    expect(heroText).not.toMatch(/https?:\/\//);
    expect(heroText).not.toMatch(/-?\d+\.\d{4,}/);

    // Final assertion — no console errors or stray 4xx leaked during the journey.
    if (health.consoleErrors.length) {
      console.log("Unexpected console.error during smoke:", health.consoleErrors);
    }
    if (health.failedRequests.length) {
      console.log("Unexpected failed requests during smoke:", health.failedRequests);
    }
    expect(health.consoleErrors, "no unexpected console.error during smoke journey").toEqual([]);
    expect(health.failedRequests, "no unexpected 4xx/5xx during smoke journey").toEqual([]);
  });
});
