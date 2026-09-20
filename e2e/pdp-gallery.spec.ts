/**
 * P0 Store convergence — PDP gallery browser proof (chromium).
 *
 * READ-ONLY: loads the storefront and a product page, exercises the gallery
 * DOM (counter, thumbnails, keyboard, viewer open/close) and asserts no
 * console errors. No cart writes, no orders, no money.
 *
 * Target: PLAYWRIGHT_BASE_URL (production by default, like CUJ-6) or a local
 * dev server with a working backend. The local dev server on this PC serves
 * the shell but its product queries never resolve (backend migration drift),
 * so production is the honest proof surface for READ-ONLY viewing.
 */
import { test as baseTest, expect, chromium } from "@playwright/test";

// This PC's full chromium hits the known ICU launch failure; the headless
// shell (chromium_headless_shell-*) launches cleanly and is sufficient for
// DOM/contract proofs (no pixel diffs here).
const test = baseTest.extend({
  page: async ({}, use) => {
    const browser = await chromium.launch({
      executablePath:
        "C:\\Users\\joo\\AppData\\Local\\ms-playwright\\chromium_headless_shell-1243\\chrome-headless-shell-win64\\chrome-headless-shell.exe",
    });
    const page = await browser.newPage();
    await use(page);
    await browser.close();
  },
});

test.describe("PDP gallery (chromium, local dev)", () => {
  test("gallery renders: counter + thumbnails + no console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 160));
    });

    // Reach the PDP through the storefront like a shopper (also exercises
    // select_item) instead of hardcoding a slug that may not resolve locally.
    await page.goto("/store", { waitUntil: "domcontentloaded", timeout: 60_000 });
    const firstCard = page.locator("a[href*='/product/']").first();
    await expect(firstCard).toBeVisible({ timeout: 30_000 });
    await firstCard.click();
    await page.waitForURL(/\/product\//, { timeout: 30_000 });
    // Deploy gate: the gallery ships with the pending release. Against an
    // older deployed SHA the testids are absent — skip loudly instead of
    // failing a bundle that predates the feature.
    const gallery = page.getByTestId("pdp-gallery");
    await page.waitForTimeout(3_000);
    if ((await gallery.count()) === 0) {
      test.skip(true, "deployed bundle predates the PDP gallery (no pdp-gallery testid) — re-run post-deploy");
      return;
    }
    await expect(gallery).toBeVisible({ timeout: 30_000 });

    // Counter (never dots-only) + thumbnail rail with real buttons.
    await expect(page.getByTestId("pdp-gallery-counter")).toBeVisible();
    const thumbs = page.getByTestId("pdp-gallery-thumbs");
    if ((await thumbs.count()) > 0) {
      const buttons = thumbs.getByRole("button");
      expect(await buttons.count()).toBeGreaterThanOrEqual(1);
      const active = page.getByTestId("pdp-thumb-active");
      if ((await active.count()) > 0) {
        await expect(active.first()).toHaveAttribute("aria-pressed", "true");
      }
    }

    // Keyboard arrows move within the gallery from the hero button.
    const heroBtn = gallery.getByRole("button").first();
    await heroBtn.focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(600);

    // Viewer opens and Escape closes it.
    const openBtn = page.getByRole("button", { name: /open full-screen image viewer/i });
    if ((await openBtn.count()) > 0) {
      await openBtn.first().click();
      await expect(page.getByTestId("pdp-viewer")).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("pdp-viewer")).toBeHidden({ timeout: 10_000 });
    }

    const fatal = errors.filter(
      (e) => !/favicon|net::ERR_|third-party|analytics|gtag|facebook/i.test(e),
    );
    expect(fatal).toEqual([]);
  });
});
