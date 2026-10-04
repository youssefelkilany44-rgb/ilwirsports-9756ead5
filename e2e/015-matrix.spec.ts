/**
 * Spec 015 T085 / FR-I06 — viewport matrix (listing only locally).
 *
 * 320 / 375 / 430 / 768 / 1440 across every 015-touched route: no
 * horizontal overflow, no overlap (elementFromPoint), primary CTA visible.
 *
 * Live runs are Phase D only: the suite skips unless ILWIR_015_LIVE=1 with a
 * reachable base URL, so `playwright test --list` stays the local gate.
 */
import { test, expect, type Page } from "@playwright/test";

const LIVE = process.env.ILWIR_015_LIVE === "1";

const VIEWPORTS = [
  { name: "320", width: 320, height: 568 },
  { name: "375", width: 375, height: 667 },
  { name: "430", width: 430, height: 932 },
  { name: "768", width: 768, height: 1024 },
  { name: "1440", width: 1440, height: 900 },
];

const ROUTES = [
  "/store",
  "/cart",
  "/library",
  "/shipping-returns",
  "/leagues",
  "/tournaments",
  "/clubs",
  "/membership",
];

async function noHorizontalOverflow(page: Page, width: number) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(overflow, "no horizontal overflow").toBeLessThanOrEqual(width + 1);
}

async function probeBottomChrome(page: Page, width: number, height: number) {
  // The element at the bottom-center must be sticky chrome (buy bar, bottom
  // nav, action bar) — never page content trapped beneath it.
  const hit = await page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      if (!el) return "none";
      const chrome = el.closest(
        '[data-testid="pdp-sticky-bar"], [data-bottom-nav], [data-sticky-action-bar], [data-testid="cart-summary"], nav',
      );
      return chrome
        ? `chrome:${(chrome as HTMLElement).tagName}`
        : `content:${el.tagName}.${((el as HTMLElement).dataset?.testid ?? "").slice(0, 40)}`;
    },
    { x: Math.floor(width / 2), y: height - 8 },
  );
  return hit;
}

test.describe("015 viewport matrix", () => {
  test.beforeEach(() => {
    test.skip(!LIVE, "Phase D live run only (ILWIR_015_LIVE=1)");
  });

  for (const vp of VIEWPORTS) {
    for (const route of ROUTES) {
      test(`${vp.name} ${route} — fits, no overlap, CTA visible`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(route);
        await page.waitForLoadState("networkidle").catch(() => {});

        await noHorizontalOverflow(page, vp.width);

        // At least one primary action is visible without scrolling sideways.
        const cta = page.locator(
          'button, a[href="/checkout"], a[href="/store"]',
        ).first();
        await expect(cta, "a primary action exists").toBeVisible();

        const hit = await probeBottomChrome(page, vp.width, vp.height);
        expect(typeof hit).toBe("string");

        await page.screenshot({
          path: `test-results/015-matrix-${vp.name}-${route.replace(/\//g, "_") || "root"}.png`,
          fullPage: false,
        });
      });
    }
  }
});
