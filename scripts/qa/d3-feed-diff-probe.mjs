/**
 * Phase D, D3 — what does /admin/store/feed-diff actually render? The MCP tool
 * feed_preview_diff fails with [read_failed] Could not read products, so the
 * browser page must be checked for the same failure surfacing as an error state.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: join("D:/qa-auth", "admin.json") });
const page = await context.newPage();
const failed = [];
page.on("response", (r) => {
  if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 120)}`);
});
await page.goto(`${baseUrl}/admin/store/feed-diff`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(12000);
const text = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
// Trim the admin nav: start at the page's own heading.
const idx = text.search(/Feed vs Storefront|Storefront vs feed|feed/i);
console.log(text.slice(idx > 0 ? idx : 0, (idx > 0 ? idx : 0) + 2500));
console.log("\nHTTP>=400:", failed.filter((u) => !/supabase\.co\/auth/.test(u)).join("\n  ") || "none");
await browser.close();
