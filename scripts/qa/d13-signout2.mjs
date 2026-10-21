import { chromium } from "playwright";
import { existsSync } from "node:fs";
const baseUrl = "https://ilwirsports.app";
const launchOptions = { headless: true };
if (existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe")) launchOptions.executablePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const b = await chromium.launch(launchOptions);
const c = await b.newContext();
const p = await c.newPage();
await p.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(2500);
await p.locator('input[type="email"], input[name="email"]').first().fill(process.env.QA_EMAIL);
await p.locator('input[type="password"]').first().fill(process.env.QA_PASSWORD);
await p.locator('button[type="submit"]').first().click().catch(()=>{}); await p.waitForTimeout(6000);
console.log("signed in:", p.url().replace(baseUrl, ""));
for (const path of ["/settings/account", "/profile"]) {
  await p.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(6000);
  const t = await p.evaluate(() => document.body.innerText);
  const low = t.toLowerCase();
  const hits = [];
  for (const kw of ["sign out", "log out", "logout", "signout"]) { const i = low.indexOf(kw); if (i >= 0) hits.push(kw + "@" + i); }
  console.log(`\n${path} (${t.length}c) url=${p.url().replace(baseUrl,"")} signout-hits=${hits.join(",")||"NONE"}`);
  if (hits.length) { const i = low.indexOf(hits[0].split("@")[0]); console.log("  context:", t.slice(Math.max(0,i-150), i+80).replace(/\n{2,}/g,"\n")); }
}
// last resort: enumerate every button/link label on /settings/account
await p.goto(`${baseUrl}/settings/account`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(5000);
const labels = await p.evaluate(() => [...document.querySelectorAll("button,a")].map(e => (e.textContent||"").trim()).filter(Boolean).slice(0,40));
console.log("\nall controls on /settings/account:", JSON.stringify(labels));
await b.close();
