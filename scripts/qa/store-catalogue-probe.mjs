/**
 * Does the deployed /store actually RENDER catalogue rows?
 * Waits for network idle and for product links to appear, then counts them.
 * Read-only.
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const baseUrl = process.argv[2] ?? "https://ilwirsports.app";
const label = process.argv[3] ?? "live";
mkdirSync("outputs/browser", { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_EXE });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e.message)));

const out = { baseUrl, label, at: new Date().toISOString() };

await page.goto(`${baseUrl.replace(/\/$/, "")}/store`, { waitUntil: "load", timeout: 60000 });
try {
  await page.waitForLoadState("networkidle", { timeout: 25000 });
} catch {
  out.networkidle = "timeout";
}

// Wait explicitly for any product link or price text to appear.
let appeared = false;
try {
  await page.waitForFunction(
    () => /MYR\s?\d/.test(document.body.innerText) || document.querySelectorAll('a[href*="/store/"]').length > 0,
    { timeout: 30000 },
  );
  appeared = true;
} catch {
  appeared = false;
}

out.catalogueAppeared = appeared;
out.productLinks = await page.evaluate(() =>
  Array.from(new Set(Array.from(document.querySelectorAll('a[href*="/store/"]')).map((a) => a.getAttribute("href")))).slice(0, 20),
);
out.priceTexts = await page.evaluate(() => (document.body.innerText.match(/MYR\s?[\d,]+(\.\d{2})?/g) ?? []).slice(0, 20));
out.headings = await page.evaluate(() =>
  Array.from(document.querySelectorAll("h1,h2,h3")).map((h) => h.innerText.trim()).filter(Boolean).slice(0, 20),
);
out.emptyOrErrorCopy = await page.evaluate(() => {
  const t = document.body.innerText;
  const hits = t.match(/[^\n]*(no products|nothing here|couldn't load|could not load|unavailable|failed to load|error)[^\n]*/gi);
  return (hits ?? []).slice(0, 10);
});
out.pageErrors = errs.slice(0, 6);
out.bodyTail = (await page.evaluate(() => document.body.innerText)).slice(-1200);

await browser.close();
const f = `outputs/browser/catalogue-${label}.json`;
writeFileSync(f, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
console.log("WROTE " + f);
