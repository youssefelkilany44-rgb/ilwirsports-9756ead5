import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";
const baseUrl = "https://ilwirsports.app";
const launchOptions = { headless: true };
if (existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe")) launchOptions.executablePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const LEAGUE = "bba716fc-101d-483b-9dfe-a140c65ab6d7";
const browser = await chromium.launch(launchOptions);
const ctx = await browser.newContext({ storageState: join("D:/qa-auth", "qa_buyer_pro.json") });
const page = await ctx.newPage();
const errs = [];
page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
for (const p of [`/leagues/${LEAGUE}`, `/leagues/${LEAGUE}/console`]) {
  await page.goto(`${baseUrl}${p}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(12000);
  const t = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
  console.log(`\n===== ${p} (${t.length}c) =====`);
  console.log(t.slice(-900));
  console.log("console errors:", errs.slice(-3).join(" | ") || "none");
}
await browser.close();
