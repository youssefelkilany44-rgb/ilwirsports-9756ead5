// Overnight probe 2: product cards, PDP price, 375px mobile.
import { test, expect } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4186";

test.describe("overnight store probe 2", () => {
  test("store lists products; PDP shows price + buy", async ({ page }) => {
    test.setTimeout(180000);
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
    page.on("pageerror", (e) => errors.push("PAGEERROR: " + String(e).slice(0, 200)));
    await page.goto(`${BASE}/store`, { waitUntil: "commit", timeout: 90000 });
    await page.waitForTimeout(10000);
    // scroll to trigger lazy product grids
    await page.evaluate(() => window.scrollBy(0, 1500));
    await page.waitForTimeout(4000);
    await page.evaluate(() => window.scrollBy(0, 2500));
    await page.waitForTimeout(4000);
    const rmCount = await page.getByText(/RM\s?\d/i).count();
    const links = await page.locator('a[href*="/product/"]').count();
    console.log(`PRODUCT_SIGNALS: rm_prices=${rmCount} pdp_links=${links}`);
    console.log("ERRORS:" + JSON.stringify(errors.slice(0, 8)));
    await page.screenshot({ path: "test-results/overnight-store-grid.png" });
    // click first PDP link if present
    if (links > 0) {
      const href = await page.locator('a[href*="/product/"]').first().getAttribute("href");
      console.log("FIRST_PDP:" + href);
      await page.locator('a[href*="/product/"]').first().click();
      await page.waitForTimeout(8000);
      const pdp = (await page.locator("body").innerText()).slice(0, 800);
      console.log("PDP_HEAD: " + pdp.replace(/\n/g, " | ").slice(0, 500));
      await page.screenshot({ path: "test-results/overnight-pdp.png" });
    }
    expect(links, "A price elsewhere on the page cannot substitute for a real product link").toBeGreaterThan(0);
    expect(rmCount, "Catalogue must render a MYR price").toBeGreaterThan(0);
    await expect(page).toHaveURL(/\/product\/[^/?#]+/);
    await expect(page.getByText(/RM\s?\d/i).first()).toBeVisible();
    expect(errors, "Store/PDP console and runtime errors").toEqual([]);
  });

  test("375px mobile: store + cart without horizontal overflow", async ({ browser }) => {
    test.setTimeout(180000);
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true });
    const page = await ctx.newPage();
    for (const route of ["/store", "/cart"]) {
      await page.goto(`${BASE}${route}`, { waitUntil: "commit", timeout: 90000 });
      await page.waitForTimeout(8000);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      console.log(`${route} overflow_px=${overflow}`);
      expect(overflow, `${route} horizontal overflow at 375px`).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `test-results/overnight-375${route.replace(/\//g, "-")}.png` });
    }
    await ctx.close();
  });
});
