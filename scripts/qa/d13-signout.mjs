import { chromium } from "playwright";
import { existsSync } from "node:fs";
const baseUrl = "https://ilwirsports.app";
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;
const browser = await chromium.launch(launchOptions);
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
await page.locator('input[type="email"], input[name="email"]').first().fill(process.env.QA_EMAIL ?? "");
await page.locator('input[type="password"]').first().fill(process.env.QA_PASSWORD ?? "");
await page.locator('button[type="submit"]').first().click().catch(() => {});
await page.waitForTimeout(6000);
console.log("signed in at:", page.url().replace(baseUrl, ""));
await page.goto(`${baseUrl}/settings/account`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(4000);
console.log("orders url:", page.url().replace(baseUrl, ""));
// every button/a in the header area
const all = await page.evaluate(() =>
  [...document.querySelectorAll("header button, header a, nav button, nav a")]
    .map((el) => ({ t: (el.textContent ?? "").trim().slice(0, 24), a: el.getAttribute("aria-label") }))
    .filter((x) => x.t || x.a)
    .slice(0, 25),
);
console.log("header controls:", JSON.stringify(all));
await browser.close();
