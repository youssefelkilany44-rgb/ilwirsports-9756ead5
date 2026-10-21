import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseUrl = "https://ilwirsports.app";
const launchOptions = { headless: true };
if (existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe"))
  launchOptions.executablePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const LEAGUE_TEAM = "bba716fc-101d-483b-9dfe-a140c65ab6d7";
const FIXTURE = "16a6b96f-112d-4563-8d79-41b7a5f09b57";
const LEAGUE_FLEX = "f901277a-abe1-4cf9-b33d-ff20926adf54";
const SESSION_PAID = "8e138526-f7ee-4207-ad18-82e8e2081f7c";

const BATCHES = {
  d6: [
    `/leagues/${LEAGUE_TEAM}`,
    `/leagues/${LEAGUE_FLEX}`,
    `/leagues/${LEAGUE_TEAM}/console`,
    `/flexmatch/${LEAGUE_TEAM}/${FIXTURE}`,
    `/flexmatch/${LEAGUE_FLEX}/00000000-0000-0000-0000-000000000000`,
    `/admin/flex-disputes`,
    `/admin/leagues`,
    `/admin/competitions`,
    `/tournaments`,
  ],
  d5: [
    `/sessions/${SESSION_PAID}`,
    `/sessions/${SESSION_PAID}/info`,
    `/sessions/${SESSION_PAID}/host`,
    `/sessions/${SESSION_PAID}/payments`,
    `/sessions/${SESSION_PAID}/requests`,
    `/sessions/${SESSION_PAID}/recap`,
    `/sessions?tab=mine`,
  ],
  d8: ["/membership", "/membership/billing", `/verify/pro`, `/settings/account`],
  d13: [
    "/signup",
    "/login",
    "/forgot-password",
    "/reset-password",
    "/onboarding/gender",
    "/onboarding/phone",
    "/settings/phone",
    "/settings/data/export",
    "/settings/data/delete",
    "/admin/login",
    "/admin/forgot-password",
    "/admin/auth-emails",
    "/.lovable/oauth/consent",
  ],
};

const batch = process.argv[2];
const routes = BATCHES[batch];
if (!routes) {
  console.error("usage: node d678-d13-sweep.mjs <d6|d5|d8|d13>");
  process.exit(1);
}
const stateFile = process.argv[3] ?? "admin.json";

const browser = await chromium.launch(launchOptions);
// D13 auth screens must be measured SIGNED OUT: with a session present the
// login/signup routes immediately redirect, which is a different (and already
// proven) path. Pass "none" to get a clean context.
const ctx =
  stateFile === "none"
    ? await browser.newContext()
    : await browser.newContext({ storageState: join("D:/qa-auth", stateFile) });
const page = await ctx.newPage();
const errs = [];
page.on("console", (m) => {
  if (m.type() === "error") errs.push(m.text().slice(0, 150));
});

console.log(`### batch=${batch} state=${stateFile}`);
for (const route of routes) {
  errs.length = 0;
  let status = 0;
  try {
    const res = await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    status = res?.status() ?? 0;
  } catch {
    console.log(`\n${route}\n  NAV-FAILED`);
    continue;
  }
  await page.waitForTimeout(9000);
  const text = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
  const low = text.toLowerCase();
  const surface = /something went wrong|unexpected error|application error/.test(low);
  const finalUrl = page.url().replace(baseUrl, "");
  const uniq = [...new Set(errs)].slice(0, 3);
  console.log(
    `\n${route}\n  http=${status} url=${finalUrl} len=${text.length} errorSurface=${surface} consoleErr=${uniq.length}`,
  );
  if (uniq.length) console.log(`  errs: ${uniq.join(" || ")}`);
  console.log(`  head: ${text.slice(0, 220).replace(/\n/g, " | ")}`);
}
await browser.close();
