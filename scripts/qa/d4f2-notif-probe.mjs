import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseUrl = "https://ilwirsports.app";
const launchOptions = { headless: true };
if (existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe"))
  launchOptions.executablePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const ROUTES = [
  "/admin/notifications/monitoring",
  "/admin/notifications/campaigns/status",
  "/admin/notifications/deep-link-tester",
];

const browser = await chromium.launch(launchOptions);
const ctx = await browser.newContext({ storageState: join("D:/qa-auth", "admin.json") });
const page = await ctx.newPage();

const consoleErrors = [];
const badResponses = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200));
});
page.on("response", async (r) => {
  const u = r.url();
  if (u.includes("_serverFn") || u.includes("?createServerFn")) {
    if (r.status() >= 400) {
      let body = "";
      try {
        body = (await r.text()).slice(0, 300);
      } catch {}
      badResponses.push({ status: r.status(), url: u.slice(0, 160), body });
    }
  }
});

for (const route of ROUTES) {
  consoleErrors.length = 0;
  badResponses.length = 0;
  await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(13000);
  const text = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
  const restHits = text.toLowerCase().includes("something went wrong") || text.toLowerCase().includes("unexpected error");
  console.log(`\n===== ${route} (${text.length}c) =====`);
  console.log("first 320:", text.slice(0, 320).replace(/\n/g, " | "));
  console.log("error-surface:", restHits);
  console.log("console errors:", consoleErrors.length ? consoleErrors.slice(0, 4).join(" || ") : "none");
  console.log("bad serverFn responses:", badResponses.length ? JSON.stringify(badResponses.slice(0, 3)) : "none");
}

await browser.close();
