/**
 * Phase D, Task 0b — mint a saved sign-in state for a QA account the owner has released for testing.
 *
 * The owner pasted the account list and said these accounts may be used. Credentials arrive through
 * QA_EMAIL / QA_PASSWORD environment variables only: this script never accepts them as argv (argv
 * lands in shell history and process lists) and never prints a password or a token.
 *
 * Usage:
 *   QA_EMAIL=<email> QA_PASSWORD=<password> node scripts/qa/mint-auth-state.mjs <label> [baseUrl]
 *
 * Output: D:/qa-auth/<label>.json (outside the repo, gitignored, one file per label)
 * Prints: the label, the email, the final URL, and whether the app is signed in.
 *
 * Same guarantees as capture-auth-state.mjs (the owner-run variant):
 *  - the state is written only once a Supabase auth token exists AND the app has left /login;
 *  - one file per label — Supabase rotates refresh tokens, so two runs must never share a file.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const label = (process.argv[2] ?? "").trim();
const baseUrl = (process.argv[3] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const email = process.env.QA_EMAIL ?? "";
const password = process.env.QA_PASSWORD ?? "";

if (!/^[a-z0-9_-]{2,32}$/i.test(label)) {
  console.error("Usage: QA_EMAIL=<email> QA_PASSWORD=<password> node scripts/qa/mint-auth-state.mjs <label> [baseUrl]");
  process.exit(2);
}
if (!email || !password) {
  console.error("QA_EMAIL and QA_PASSWORD must be set in the environment.");
  process.exit(2);
}

const OUT_DIR = process.env.QA_AUTH_DIR ?? "D:/qa-auth";
const OUT_FILE = join(OUT_DIR, `${label}.json`);

mkdirSync(OUT_DIR, { recursive: true });

// Prefer the system Chrome when present: the Playwright-managed build in this repo's
// node_modules is pinned to a revision that is not downloaded on this machine.
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext();
const page = await context.newPage();

let tokenStatus = null;
page.on("response", (resp) => {
  if (resp.url().includes("token?grant_type=password")) tokenStatus = resp.status();
});

console.log(`\nMinting state for label "${label}" (${email})`);
// networkidle + an explicit selector wait: the login form is a client-rendered SPA
// route, so domcontentloaded is too early to fill (hydration races the fill).
await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
await page.waitForSelector('input[type="email"]', { state: "visible" });

await page.fill('input[type="email"]', email);
await page.fill('input[type="password"]', password);
// The first submit button on /login is the Sign in CTA (the tab buttons are plain buttons).
await page.click('button[type="submit"]');

const started = Date.now();
let signedIn = null;

try {
  for (;;) {
    if (Date.now() - started > 60_000) throw new Error("Timed out waiting for sign-in.");

    const state = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
      if (!key) return { token: false, path: location.pathname };
      return { token: true, path: location.pathname };
    });

    if (state.token && !state.path.startsWith("/login")) {
      signedIn = state;
      break;
    }
    // A 4xx on the token endpoint means the credentials were refused — stop early, no file.
    if (tokenStatus !== null && tokenStatus >= 400) {
      throw new Error(`Sign-in refused by the auth endpoint (HTTP ${tokenStatus}).`);
    }
    await page.waitForTimeout(500);
  }

  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1500);

  const state = await context.storageState();
  writeFileSync(OUT_FILE, JSON.stringify(state, null, 2), "utf8");

  console.log(`Saved ${OUT_FILE}`);
  console.log(`Landed on: ${page.url()}`);
  console.log(`Signed in: yes (token present, off /login)`);
} catch (e) {
  console.error(`\nNot saved: ${e?.message ?? String(e)}`);
  console.error(`Landed on: ${page.url()}`);
  console.error("No file was written.");
  process.exitCode = 1;
} finally {
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
}
