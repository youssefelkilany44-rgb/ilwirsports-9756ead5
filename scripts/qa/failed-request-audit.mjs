import { chromium } from "playwright";
const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5199";
const CHROME =
  process.env.QA_CHROME ??
  "C:\\Users\\joo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
const page = await ctx.newPage();
const fails = [];
page.on("response", (r) => {
  if (r.status() >= 400) fails.push(`${r.status()} ${r.request().method()} ${r.url()}`);
});
page.on("requestfailed", (r) => fails.push(`FAILED ${r.method()} ${r.url()} :: ${r.failure()?.errorText}`));
for (const route of ["/", "/store"]) {
  fails.length = 0;
  await page.goto(BASE + route, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  console.log(`\n=== ${route} — ${fails.length} failing requests ===`);
  for (const f of [...new Set(fails)]) console.log("  " + f);
}
await browser.close();
