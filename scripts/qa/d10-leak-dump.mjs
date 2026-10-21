/**
 * Phase D, D10 — content dump for the three surfaces that did not resolve to a
 * clean denial: store_manager on /admin/permissions-test (1 e-mail seen) and
 * player_f on /admin/debug-panel + /admin/client-errors (376-char bodies).
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseUrl = "https://ilwirsports.app";
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const CASES = [
  { file: "qa_store_mgr.json", path: "/admin/permissions-test" },
  { file: "player_f.json", path: "/admin/debug-panel" },
  { file: "player_f.json", path: "/admin/client-errors" },
];

const browser = await chromium.launch(launchOptions);
for (const c of CASES) {
  const context = await browser.newContext({ storageState: join("D:/qa-auth", c.file) });
  const page = await context.newPage();
  await page.goto(`${baseUrl}${c.path}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(12000);
  const text = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
  console.log(`\n########## ${c.file} → ${c.path} (${page.url().replace(baseUrl, "")}) ##########`);
  console.log(text.slice(0, 1600));
  await context.close();
}
await browser.close();
