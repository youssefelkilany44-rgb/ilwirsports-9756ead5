/**
 * Phase D, Task 0 — capture a saved sign-in state so agents never type a password.
 *
 * The owner runs this once per account label and signs in by hand. Everything after sign-in is
 * driven by an agent using the saved state. This script NEVER reads, asks for or types a password
 * or an OTP: it only waits for the session token to appear, then writes the storage state.
 *
 * Usage:
 *   node scripts/qa/capture-auth-state.mjs <label> [baseUrl]
 *
 * Labels used by Phase D:
 *   admin · player_m · player_nocat · pro_buyer · free_b · free_c   (+ new accounts as created)
 *
 * Output: D:\qa-auth\<label>.json  (outside the repo, never committed)
 * Prints: the signed-in email only.
 *
 * Rules this script enforces:
 *  - headed browser, so the owner can see and drive the sign-in themselves;
 *  - the state is written only once Supabase has stored an auth token, so a half-finished
 *    sign-in cannot produce a useless file;
 *  - one file per label. Two agents must never share one file: Supabase rotates refresh tokens
 *    and reuse detection signs the account out everywhere.
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const label = (process.argv[2] ?? "").trim();
const baseUrl = (process.argv[3] ?? "https://ilwirsports.app").replace(/\/+$/, "");

if (!/^[a-z0-9_-]{2,32}$/i.test(label)) {
  console.error("Usage: node scripts/qa/capture-auth-state.mjs <label> [baseUrl]");
  console.error("  <label> is a short account name, e.g. admin, player_m, pro_buyer.");
  process.exit(2);
}

const OUT_DIR = process.env.QA_AUTH_DIR ?? "D:/qa-auth";
const OUT_FILE = join(OUT_DIR, `${label}.json`);
const TIMEOUT_MS = 10 * 60 * 1000; // the owner signs in at human speed

mkdirSync(OUT_DIR, { recursive: true });

const browser = await chromium.launch({ headless: false });
const context = await browser.newContext();
const page = await context.newPage();

console.log(`\nOpening ${baseUrl}/login`);
console.log("Sign in by hand in the window that just opened. Do not close it.");
console.log("This script does not see or store your password.\n");

await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });

const started = Date.now();
let email = null;

try {
  // Wait for a Supabase auth token to exist AND the app to leave /login. The token alone is not
  // enough: the app sets it before the redirect, and a mid-sign-in capture would be unusable.
  for (;;) {
    if (Date.now() - started > TIMEOUT_MS) throw new Error("Timed out waiting for sign-in.");

    const state = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
      if (!key) return { token: false, path: location.pathname, email: null };
      let email = null;
      try {
        const raw = JSON.parse(localStorage.getItem(key) ?? "{}");
        email = raw?.user?.email ?? null;
      } catch {
        /* token exists but is not readable yet */
      }
      return { token: true, path: location.pathname, email };
    });

    if (state.token && !state.path.startsWith("/login")) {
      email = state.email;
      break;
    }
    await page.waitForTimeout(500);
  }

  // Let the app finish its post-sign-in work (profile fetch, redirect) before snapshotting.
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1500);

  const state = await context.storageState();
  writeFileSync(OUT_FILE, JSON.stringify(state, null, 2), "utf8");

  const cookies = state.cookies?.length ?? 0;
  const origins = state.origins?.length ?? 0;
  console.log(`Saved ${OUT_FILE}`);
  console.log(`Signed in as: ${email ?? "(email not readable — check the app)"}`);
  console.log(`Cookies: ${cookies} · localStorage origins: ${origins}`);
  console.log("\nHand this label to the agent. It will reuse the file; it never sees a password.");
  console.log("If a run lands on /login, the state expired — re-run this script for that label.\n");
} catch (e) {
  console.error(`\nNot saved: ${e?.message ?? String(e)}`);
  console.error("No file was written. Re-run and complete the sign-in in the window.\n");
  process.exitCode = 1;
} finally {
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
}
