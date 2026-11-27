/**
 * R99 Phase D owner annotations — public (anonymous) responsive regression.
 * Only run after the exact R99 /version.json source digest goes live.
 * No customer order is created, and no payment requests are initiated.
 */
const { chromium } = require("playwright");
const SITE = "https://ilwirsports.app";
(async () => {
  let browser;
  const result = { at: new Date().toISOString(), page: "/product/ilwir-obsidian-energy", widths: [], pageErrors: [], serverErrors: [] };
  try {
    browser = await chromium.launch({ headless: true, channel: "chrome" }).catch(() => chromium.launch({ headless: true }));
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    page.on("pageerror", (error) => result.pageErrors.push(String(error.message).slice(0, 160)));
    page.on("response", (response) => {
      if (response.status() >= 500) {
        const u = new URL(response.url());
        result.serverErrors.push({ status: response.status(), host: u.hostname, path: u.pathname });
      }
    });
    const response = await page.goto(SITE + result.page, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.locator('[data-testid="pdp-payment-chips"]:visible').first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(750);
    for (const width of [375, 390, 430, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(160);
      const block = page.locator('[data-testid="pdp-payment-chips"]:visible');
      const count = await block.count();
      const text = count ? (await block.first().innerText()).replace(/\s+/g, " ").trim() : "";
      const state = count ? await block.first().getAttribute("data-state") : null;
      const body = await page.locator("body").innerText();
      const visibleBox = count ? await block.first().boundingBox() : null;
      result.widths.push({
        width, count, state,
        choices: ["HitPay", "WhatsApp", "DuitNow"].filter(x => text.includes(x)),
        hasPauseBanner: body.includes("Checkout temporarily paused"),
        hasKitPriceError: body.includes("We couldn't confirm the kit price"),
        inViewport: !!visibleBox && visibleBox.x >= 0 && visibleBox.x + visibleBox.width <= width + 2,
        docWidth: await page.evaluate(() => document.documentElement.scrollWidth),
      });
    }
    await ctx.close();
    result.httpStatus = response?.status();
    console.log("R99_LIVE_ANNOTATION_JSON " + JSON.stringify(result));
    if (result.httpStatus !== 200 || result.pageErrors.length || result.serverErrors.length ||
      result.widths.some(x => x.count !== 1 || x.hasPauseBanner || !x.inViewport || x.docWidth > x.width || x.state !== "selected")) {
      throw new Error("The public product annotation gate failed");
    }
  } catch (error) {
    console.log("R99_LIVE_ANNOTATION_FAIL " + String(error.message).slice(0, 450));
    process.exitCode = 1;
  } finally { if (browser) await browser.close(); }
})();
