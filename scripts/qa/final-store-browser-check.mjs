/**
 * Real-browser acceptance for the deployed Store + a local candidate preview.
 * Read-only: navigates, measures DOM, never submits a payment.
 *
 * Usage: node scripts/qa/final-store-browser-check.mjs <baseUrl> <label>
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const baseUrl = process.argv[2] ?? "https://ilwirsports.app";
const label = process.argv[3] ?? "live";
const outDir = "outputs/browser";
mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { name: "375", width: 375, height: 812 },
  { name: "1280", width: 1280, height: 900 },
];

const browser = await chromium.launch({ channel: undefined, executablePath: process.env.PW_CHROMIUM_EXE });
const report = { baseUrl, label, at: new Date().toISOString(), probes: [] };

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e.message)));
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });

  for (const path of ["/store", "/version.json"]) {
    const url = baseUrl.replace(/\/$/, "") + path;
    let status = null;
    let bodyText = "";
    let productCards = 0;
    let priceTexts = [];
    let overflow = 0;
    try {
      const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      status = res?.status() ?? null;
      await page.waitForTimeout(2500);
      bodyText = (await page.locator("body").innerText().catch(() => "")) || "";
      productCards = await page.locator('[data-testid*="product"], a[href*="/store/"]').count();
      priceTexts = (bodyText.match(/MYR\s?[\d,]+(\.\d{2})?/g) ?? []).slice(0, 12);
      overflow = await page.evaluate(() => {
        const de = document.documentElement;
        return Math.max(0, de.scrollWidth - de.clientWidth);
      });
    } catch (e) {
      bodyText = `NAVIGATION_FAILED: ${String(e.message)}`;
    }
    report.probes.push({
      viewport: vp.name,
      path,
      status,
      overflowPx: overflow,
      productCards,
      priceTexts,
      bodyExcerpt: bodyText.slice(0, 700),
      emptyShopClaim: /no products|nothing here|empty/i.test(bodyText),
      errorClaim: /couldn't load|could not load|unavailable|error/i.test(bodyText),
    });
  }

  report.probes.push({ viewport: vp.name, pageErrors, consoleErrors: consoleErrors.slice(0, 8) });
  await context.close();
}

await browser.close();
const file = `${outDir}/final-store-${label}.json`;
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.log(`\nWROTE ${file}`);
