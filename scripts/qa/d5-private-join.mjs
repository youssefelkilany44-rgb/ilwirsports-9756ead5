/**
 * Phase D, D5 — can a NON-INVITED player join a PRIVATE session?
 *
 * host_get_share_links says private sessions have no /join link (join_url: null),
 * but /join/<slug> resolves 200 for the private QA session. This opens it as
 * qa_playerf (not invited, not the host) and reports what the page offers and
 * whether the join action succeeds.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseUrl = "https://ilwirsports.app";
const SLUG = "qa-d5-session-lifecycle";
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: join("D:/qa-auth", "player_f.json") });
const page = await context.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e?.message ?? e)));

await page.goto(`${baseUrl}/join/${SLUG}`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(7000);
const before = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
console.log("=== /join page as qa_playerf ===");
console.log(before.slice(0, 900));
console.log("url:", page.url().replace(baseUrl, ""));

const buttons = await page.evaluate(() =>
  [...document.querySelectorAll("button, a")].map((el) => (el.textContent ?? "").trim()).filter((t) => t && t.length < 40).slice(0, 20),
);
console.log("controls:", JSON.stringify(buttons));

// try the primary join action if one is offered
const joinBtn = page.locator('button:has-text("Join"), button:has-text("JOIN"), button:has-text("Confirm")').first();
if (await joinBtn.count()) {
  console.log("join control found — clicking");
  await joinBtn.click().catch(() => {});
  await page.waitForTimeout(8000);
  const after = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
  console.log("=== after click ===");
  console.log(after.slice(0, 900));
  console.log("url:", page.url().replace(baseUrl, ""));
} else {
  console.log("no join control offered");
}
console.log("pageErrors:", errs.length ? errs[0] : "none");
await browser.close();
