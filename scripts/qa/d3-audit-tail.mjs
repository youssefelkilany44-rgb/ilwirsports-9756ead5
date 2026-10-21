import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";
const baseUrl = "https://ilwirsports.app";
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;
const PRODUCT_ID = "fcab8016-5601-4470-92fe-851983087dfb";
const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: join("D:/qa-auth", "admin.json") });
const page = await context.newPage();
for (const path of [`/admin/store/audit-events/${PRODUCT_ID}`, "/admin/store/mcp-audit"]) {
  await page.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(14000);
  const text = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
  console.log(`\n===== ${path} (${text.length} chars) — TAIL =====`);
  console.log(text.slice(-1300));
}
await browser.close();
