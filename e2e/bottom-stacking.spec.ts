/**
 * Visual regression — bottom UI stacking.
 *
 * Ensures sticky CTAs, floating action buttons and chat composers never
 * collide with the persistent bottom navigation on mobile viewports.
 *
 * The checks are structural (DOMRect math) so they are stable across
 * unrelated visual changes; a screenshot is also captured per case as a
 * traceable artifact.
 *
 * Run:
 *   PLAYWRIGHT_BASE_URL=http://localhost:8080 bunx playwright test e2e/bottom-stacking.spec.ts
 */
import { test, expect, Page } from "@playwright/test";

const MIN_GAP = 8; // px — visual breathing room above the tab bar

async function navBox(page: Page) {
  const nav = page.locator("[data-bottom-nav]").first();
  await nav.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
  return nav.boundingBox();
}

async function expectAbovetabs(page: Page, locator: string, label: string) {
  const nav = await navBox(page);
  if (!nav) test.skip(true, `no bottom nav present for ${label}`);
  const el = await page.locator(locator).first().boundingBox();
  if (!el) test.skip(true, `${label} not rendered`);
  expect.soft(el!.y + el!.height, `${label} bottom edge`).toBeLessThanOrEqual(
    nav!.y - MIN_GAP + 1,
  );
}

test.describe("bottom UI never collides with tab bar", () => {
  test("sticky CTA bar (StickyBottomLayout / StickyActionBar) sits above nav", async ({ page }) => {
    await page.goto("/sessions");
    await page.waitForLoadState("networkidle");
    const candidate = page.locator(
      "[data-sticky-bottom-layout],[data-sticky-action-bar]",
    );
    if ((await candidate.count()) > 0) {
      await expectAbovetabs(
        page,
        "[data-sticky-bottom-layout],[data-sticky-action-bar]",
        "sticky CTA",
      );
    }
    await page.screenshot({
      path: `test-results/bottom-stacking-sessions-list.png`,
      fullPage: false,
    });
  });

  test("FloatingActionButton sits above nav on sessions list", async ({ page }) => {
    await page.goto("/sessions");
    await page.waitForLoadState("networkidle");
    const fab = page.locator("[data-fab],a[aria-label*='Host'],button[aria-label*='Host']");
    if ((await fab.count()) === 0) test.skip(true, "no FAB on this view");
    const nav = await navBox(page);
    const box = await fab.first().boundingBox();
    if (nav && box) {
      expect.soft(box.y + box.height, "FAB bottom edge").toBeLessThanOrEqual(
        nav.y - MIN_GAP + 1,
      );
    }
    await page.screenshot({ path: `test-results/bottom-stacking-fab.png` });
  });

  test("FloatingActionContainer respects nav clearance", async ({ page }) => {
    await page.goto("/clubs");
    await page.waitForLoadState("networkidle");
    const c = page.locator("[data-floating-action-container]");
    if ((await c.count()) === 0) test.skip(true, "no container on this view");
    await expectAbovetabs(page, "[data-floating-action-container]", "FAC");
  });

  test("composer-offset token resolves above bottom-nav-h", async ({ page }) => {
    await page.goto("/");
    const values = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      const px = (k: string) => parseFloat(cs.getPropertyValue(k) || "0");
      // Resolve composed calc() values by temporarily applying them.
      const probe = document.createElement("div");
      probe.style.position = "fixed";
      probe.style.bottom = "var(--composer-offset)";
      probe.style.height = "1px";
      probe.style.width = "1px";
      document.body.appendChild(probe);
      const composerBottom = parseFloat(getComputedStyle(probe).bottom);
      probe.style.bottom = "var(--bottom-nav-h)";
      const navH = parseFloat(getComputedStyle(probe).bottom);
      probe.style.bottom = "var(--action-bar-offset)";
      const ctaBottom = parseFloat(getComputedStyle(probe).bottom);
      probe.remove();
      return { composerBottom, navH, ctaBottom, kb: px("--kb-inset") };
    });
    expect(values.composerBottom).toBeGreaterThanOrEqual(values.navH);
    expect(values.ctaBottom).toBeGreaterThanOrEqual(values.navH);
  });
});
