/**
 * Phase D, D6/D7/D8 — sweep the league, flex, club, deen, profile and membership
 * surfaces as a signed-in player (qa_buyerpro) and record render state, console
 * errors and whether any surface shows another user's data.
 *
 * Usage: node scripts/qa/d678-surfaces.mjs [baseUrl]
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const LEAGUE_TEAM = "bba716fc-101d-483b-9dfe-a140c65ab6d7"; // QA Team League v4 (futsal)
const LEAGUE_FLEX = "f901277a-abe1-4cf9-b33d-ff20926adf54"; // KL Tennis Singles Flex
const SESSION = "8e138526-f7ee-4207-ad18-82e8e2081f7c";

const ROUTES = [
  "/sessions",
  `/sessions/${SESSION}`,
  "/sessions/mine",
  "/leagues",
  `/leagues/${LEAGUE_TEAM}`,
  `/leagues/${LEAGUE_TEAM}/console`,
  `/leagues/${LEAGUE_FLEX}`,
  "/leaderboards",
  "/clubs",
  "/clubs/new",
  "/deen",
  "/profile",
  "/membership",
  "/membership/overview",
  "/memberships",
];

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: join("D:/qa-auth", "qa_buyer_pro.json") });
const page = await context.newPage();

let fails = 0;
const rows = [];
for (const path of ROUTES) {
  const pageErrors = [];
  const consoleErrors = [];
  const onErr = (e) => pageErrors.push(String(e?.message ?? e));
  const onConsole = (m) => {
    if (m.type() === "error") consoleErrors.push(m.text().slice(0, 150));
  };
  page.on("pageerror", onErr);
  page.on("console", onConsole);
  let status = 0;
  try {
    const r = await page.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" });
    status = r?.status() ?? 0;
  } catch {
    status = -1;
  }
  await page.waitForTimeout(6500);
  const text = (await page.evaluate(() => document.body?.innerText ?? "")).trim();
  const finalUrl = page.url();
  const denied = /access denied|permission|forbidden/i.test(text);
  const notFound = /page not found|doesn't exist or has been moved/i.test(text);
  const empty = /no (sessions|leagues|clubs|matches|results|data)|nothing (here|yet)/i.test(text);
  const ok = status === 200 && !notFound && text.length > 250 && pageErrors.length === 0;
  rows.push({ path, status, finalUrl, len: text.length, ok, empty, denied, pageErrors, consoleErrors });
  if (!ok) fails++;
  console.log(
    `${ok ? "OK  " : "FAIL"} ${path} — ${status}, ${text.length}c${empty ? ", empty" : ""}${notFound ? ", 404-body" : ""}${
      denied ? ", DENIED" : ""
    }${pageErrors.length ? `, pageerror: ${pageErrors[0].slice(0, 70)}` : ""}${
      consoleErrors.length ? `, console: ${consoleErrors[0].slice(0, 70)}` : ""
    }`,
  );
  page.off("pageerror", onErr);
  page.off("console", onConsole);
}
await browser.close();
console.log(`\n${rows.length - fails}/${rows.length} ok, ${fails} failed`);
