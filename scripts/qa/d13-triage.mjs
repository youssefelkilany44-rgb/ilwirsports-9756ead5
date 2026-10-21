/**
 * Phase D, D13 — triage the two failures from d13-auth.mjs:
 *  1. /signup empty submit: is the button disabled (a valid pattern) or does it
 *     submit silently (a defect)?
 *  2. sign-out: is it behind a menu rather than a bare button?
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const baseUrl = "https://ilwirsports.app";
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext();
const page = await context.newPage();

await page.goto(`${baseUrl}/signup`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(3000);
const btn = page.locator('button[type="submit"]').first();
const info = await btn.evaluate((el) => ({
  disabled: el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true",
  text: (el.textContent ?? "").trim().slice(0, 40),
}));
console.log("SIGNUP submit button:", JSON.stringify(info));
await btn.click({ force: true }).catch(() => {});
await page.waitForTimeout(2500);
const signupText = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
console.log("SIGNUP url after click:", page.url().replace(baseUrl, ""));
console.log("SIGNUP text tail:", signupText.slice(-500));

// --- sign-out discovery ---
await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2000);
const email = page.locator('input[type="email"], input[name="email"]').first();
await email.fill(process.env.QA_D13_EMAIL ?? "");
await page.locator('input[type="password"]').first().fill(process.env.QA_D13_PASSWORD ?? "");
await page.locator('button[type="submit"]').first().click().catch(() => {});
await page.waitForTimeout(5000);
console.log("\nSIGNED IN at:", page.url().replace(baseUrl, ""));

const candidates = await page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll("button, a, [role=button]")) {
    const t = (el.textContent ?? "").trim().toLowerCase();
    const al = (el.getAttribute("aria-label") ?? "").toLowerCase();
    if (/sign out|log out|logout|account|profile|menu|avatar/.test(t + " " + al)) {
      out.push({ tag: el.tagName, text: (el.textContent ?? "").trim().slice(0, 30), aria: el.getAttribute("aria-label") });
    }
  }
  return out.slice(0, 12);
});
console.log("sign-out candidates:", JSON.stringify(candidates, null, 1));

// open the account menu if there is one, then look again
for (const label of ["Account", "Profile", "Menu"]) {
  const trigger = page.locator(`button[aria-label*="${label}" i], button:has-text("${label}")`).first();
  if (await trigger.count()) {
    await trigger.click().catch(() => {});
    await page.waitForTimeout(2000);
    const after = await page.evaluate(() =>
      [...document.querySelectorAll("button, a")]
        .map((el) => (el.textContent ?? "").trim())
        .filter((t) => /sign out|log out|logout/i.test(t)),
    );
    if (after.length) {
      console.log(`after opening "${label}", sign-out items:`, after);
      break;
    }
  }
}
await browser.close();
