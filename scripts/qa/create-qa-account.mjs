/**
 * Phase D, Task 0c — create a QA account through the real sign-up form and mint its auth state.
 *
 * The owner said new accounts may be created for Phase D. This drives the real /login Sign up
 * tab: no direct auth-admin API calls, so the account passes the same validation, consent
 * capture and profile bootstrap as a real user. Credentials are generated here and printed
 * once; the state file lands in D:/qa-auth/<label>.json (outside the repo, gitignored).
 *
 * Usage:
 *   node scripts/qa/create-qa-account.mjs <label> <email> <displayName> <username> [baseUrl]
 *
 * Prints: whether the account landed signed-in (email confirmation on/off is a live setting),
 * where the state was saved (the generated password goes only to the owner-only accounts.md, never stdout). If sign-up requires email
 * verification, no state is saved and the label is reported as UNVERIFIED for the owner.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const [label, email, displayName, username] = process.argv.slice(2);
const baseUrl = (process.argv[6] ?? "https://ilwirsports.app").replace(/\/+$/, "");

if (!/^[a-z0-9_-]{2,32}$/i.test(label ?? "") || !email?.includes("@") || !displayName || !username) {
  console.error("Usage: node scripts/qa/create-qa-account.mjs <label> <email> <displayName> <username> [baseUrl]");
  process.exit(2);
}
if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) {
  console.error("username: 3-16 letters, numbers or _");
  process.exit(2);
}

const OUT_DIR = process.env.QA_AUTH_DIR ?? "D:/qa-auth";
const OUT_FILE = join(OUT_DIR, `${label}.json`);
mkdirSync(OUT_DIR, { recursive: true });

// Deterministic-per-run, strong enough for the score>=2 gate, printed once below.
// Random and unguessable; written only to the owner-only accounts file, never printed.
const password = `Qa-${randomBytes(12).toString("base64url")}-9!`;

const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext();
const page = await context.newPage();

console.log(`\nCreating account "${label}" (${email})`);
await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
await page.waitForSelector('input[type="email"]', { state: "visible" });

// Switch to the Sign up tab.
await page.click('button:has-text("Sign up")');
await page.waitForSelector('input[placeholder="Username"], input[autocomplete="username"]', { state: "visible" });

// The signup form renders after the tab switch: display name, username, email, password, confirm.
const fields = await page.$$("input");
const byPlaceholder = async (needle) => {
  for (const f of fields) {
    const ph = (await f.getAttribute("placeholder")) ?? "";
    if (ph.toLowerCase().includes(needle)) return f;
  }
  return null;
};
const fill = async (needle, value) => {
  const f = await byPlaceholder(needle);
  if (!f) throw new Error(`No field matching "${needle}"`);
  await f.fill(value);
};
await fill("name", displayName);
await fill("username", username);
await fill("email", email);
await fill("password", password);
await fill("confirm", password);

// Three consent rows (role=checkbox buttons): terms, privacy, guidelines.
const consents = await page.$$('[role="checkbox"]');
for (const c of consents) await c.click();
if (consents.length !== 3) console.log(`Warning: expected 3 consent rows, clicked ${consents.length}`);

await page.click('button[type="submit"]');

const started = Date.now();
let signedIn = null;
let verifyWall = false;

try {
  for (;;) {
    if (Date.now() - started > 45_000) break;
    const state = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
      const text = document.body.innerText;
      return {
        token: !!key,
        path: location.pathname,
        verifyWall: /verify your email|check your inbox|confirm your email/i.test(text),
      };
    });
    if (state.token && !state.path.startsWith("/login")) {
      signedIn = state;
      break;
    }
    if (state.verifyWall) {
      verifyWall = true;
      break;
    }
    await page.waitForTimeout(500);
  }

  if (signedIn) {
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(1500);
    const state = await context.storageState();
    writeFileSync(OUT_FILE, JSON.stringify(state, null, 2), "utf8");
    appendFileSync(
      join(OUT_DIR, "accounts.md"),
      `\n- label: ${label}\n  email: ${email}\n  password: ${password}\n  username: ${username}\n  display_name: ${displayName}\n  created: ${new Date().toISOString()}\n  state: ${OUT_FILE}\n`,
      "utf8",
    );
    console.log(`Created and signed in. Landed on: ${page.url()}`);
    console.log(`Saved ${OUT_FILE}`);
    console.log(`Password saved to ${join(OUT_DIR, "accounts.md")} (not printed).`);
  } else if (verifyWall) {
    console.log(`Created but BLOCKED by email verification — no state minted.`);
    console.log(`Landed on: ${page.url()}`);
    console.log(`Password saved to ${join(OUT_DIR, "accounts.md")} (not printed). Owner: confirm the email, then re-mint with mint-auth-state.mjs.`);
    appendFileSync(
      join(OUT_DIR, "accounts.md"),
      `\n- label: ${label}\n  email: ${email}\n  password: ${password}\n  username: ${username}\n  display_name: ${displayName}\n  created: ${new Date().toISOString()}\n  status: UNVERIFIED — needs owner email confirmation\n`,
      "utf8",
    );
    process.exitCode = 3;
  } else {
    console.log(`Sign-up did not complete (no token, no verification wall). Landed on: ${page.url()}`);
    console.log("No account was created; the generated password was discarded.");
    process.exitCode = 1;
  }
} catch (e) {
  console.error(`\nFailed: ${e?.message ?? String(e)}`);
  console.error(`Landed on: ${page.url()}`);
  process.exitCode = 1;
} finally {
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
}
