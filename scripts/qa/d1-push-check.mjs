/**
 * Phase D, D1 — shared-phone push handoff (the Phase C live defect).
 *
 * Phase C changed fcm_tokens writes from an upsert to a CLAIM: a token still
 * owned by another account on the same device must MOVE to the signed-in
 * user (claim_fcm_token), never fail the RLS USING expression. Live check:
 *
 *   account A enables push -> sign out -> account B on the same phone
 *   enables push -> no error banner; DB: one fcm_tokens row for that token,
 *   user_id = B; A's topic subscriptions for it gone.
 *
 * "Same phone" = one browser profile: the FCM token is bound to the service
 * worker registration, not the account. Playwright's normal contexts are
 * incognito profiles where Chrome refuses the Push API entirely
 * (crbug.com/41124656), so this runs a PERSISTENT profile outside the repo
 * and swaps the auth session in place (localStorage auth-token replacement —
 * the same technique as mint-auth-state.mjs, in reverse). To the RPC this is
 * identical to a real sign-out / sign-in on one phone.
 *
 * Registration is the app's own boot path: with the notification permission
 * already granted for the profile, SIGNED_IN triggers bootFcmAfterAuth ->
 * getDeviceToken -> claim_fcm_token. The browser only proves "no error
 * banner + card enabled"; the AUTHORITATIVE evidence is the fcm_tokens row,
 * which the evidence runner reads from the DB at the pause points (the card
 * state is client-cached and can claim success while the row is missing —
 * exactly the contradiction this lane exists to test).
 *
 * Pause protocol — the evidence runner drives the DB in between:
 *   stage "a-registered" -> wait for D:/qa-auth/d1-push-continue.json
 *                           (read A's fcm_tokens row, install A's topic-sub
 *                           fixture for that token, then release)
 *   stage "b-registered" -> wait for the same file (verify the claim moved
 *                           the row to B and dropped A's subs, then release)
 *   stage "done"         -> exit
 *
 * Usage:
 *   node scripts/qa/d1-push-check.mjs <labelA> <labelB>
 */
import { chromium } from "playwright";
import { existsSync, readFileSync, mkdirSync, writeFileSync, rmSync } from "node:fs";

const [labelA, labelB] = process.argv.slice(2);
if (!/^[a-z0-9_-]{2,32}$/i.test(labelA ?? "") || !/^[a-z0-9_-]{2,32}$/i.test(labelB ?? "")) {
  console.error("Usage: node scripts/qa/d1-push-check.mjs <labelA> <labelB>");
  process.exit(2);
}

const AUTH_DIR = process.env.QA_AUTH_DIR ?? "D:/qa-auth";
const PROFILE_DIR = `${AUTH_DIR}/${process.env.QA_PUSH_PROFILE ?? "push-profile"}`;
const CHECKPOINT = `${AUTH_DIR}/d1-push-checkpoint.json`;
const CONTINUE = `${AUTH_DIR}/d1-push-continue.json`;
const SETTINGS_URL = "https://ilwirsports.app/settings/notifications";
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

mkdirSync(PROFILE_DIR, { recursive: true });

const log = (m) => console.log(`  ${m}`);
let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};
const checkpoint = (stage, extra = {}) => {
  writeFileSync(CHECKPOINT, JSON.stringify({ stage, ...extra }, null, 2));
  log(`checkpoint written: ${CHECKPOINT} (${stage})`);
};
async function waitForRelease(timeoutMs = 900_000) {
  const started = Date.now();
  while (!existsSync(CONTINUE)) {
    if (Date.now() - started > timeoutMs) throw new Error(`release timed out after ${timeoutMs}ms`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  rmSync(CONTINUE, { force: true }); // consume so the next checkpoint blocks
}

function readAuthToken(label) {
  const state = JSON.parse(readFileSync(`${AUTH_DIR}/${label}.json`, "utf8"));
  for (const origin of state.origins ?? []) {
    for (const entry of origin.localStorage ?? []) {
      if (entry.name.endsWith("-auth-token")) return { key: entry.name, value: entry.value };
    }
  }
  throw new Error(`no auth token in ${AUTH_DIR}/${label}.json`);
}

const launchOptions = { headless: true, viewport: { width: 1280, height: 900 }, permissions: ["notifications"] };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;
const context = await chromium.launchPersistentContext(PROFILE_DIR, launchOptions);
const page = context.pages()[0] ?? (await context.newPage());

/** Set the session in place and reload once — the boot then claims the device. */
async function signInAs(label) {
  const { key, value } = readAuthToken(label);
  await page.goto("https://ilwirsports.app/", { waitUntil: "domcontentloaded" });
  await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), { key, value });
  await page.reload({ waitUntil: "networkidle" });
  log(`signed in as ${label}; waiting for the boot to claim the device token…`);
  await page.waitForTimeout(20000);
  // The push card only renders on the settings route.
  await page.goto(SETTINGS_URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);
}

const cardState = () =>
  page.evaluate(() => ({
    enabled: /Enabled on this device/i.test(document.body.innerText),
    incomplete: /registration incomplete|Push setup incomplete/i.test(document.body.innerText),
    blocked: /Blocked in browser|setup needs configuration/i.test(document.body.innerText),
  }));

try {
  console.log(`\nD1 push handoff: A=${labelA} B=${labelB} (same browser profile: ${PROFILE_DIR})`);

  // ---- Stage A ------------------------------------------------------------
  await signInAs(labelA);
  const a = await cardState();
  check("A: card shows the device enabled (no error banner)", a.enabled && !a.incomplete && !a.blocked, JSON.stringify(a));

  checkpoint("a-registered", { userA: labelA });
  log("waiting for the evidence runner to read A's token and install the fixture…");
  await waitForRelease();

  // ---- Stage B: same phone, second account --------------------------------
  const { key, value } = readAuthToken(labelB);
  await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), { key, value });
  await page.reload({ waitUntil: "networkidle" });
  log(`swapped the session to ${labelB} in the same browser profile; waiting for the boot…`);
  await page.waitForTimeout(20000);
  await page.goto(SETTINGS_URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);
  const b = await cardState();
  check("B: card shows the device enabled (no error banner)", b.enabled && !b.incomplete && !b.blocked, JSON.stringify(b));

  checkpoint("b-registered", { userB: labelB });
  log("waiting for the evidence runner to verify the claim moved the row…");
  await waitForRelease();

  // ---- Stage C: B unsubscribes from the settings card ----------------------
  await page.goto(SETTINGS_URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(4000);
  const unsub = await page.$("button:has-text(\"Unsubscribe\")");
  check("B: Unsubscribe control present while enabled", !!unsub);
  if (unsub) await unsub.click();
  await page.waitForTimeout(5000);
  const c = await page.evaluate(() => ({
    stillEnabled: /Enabled on this device/i.test(document.body.innerText),
  }));
  check("B: card left the enabled state after unsubscribe", !c.stillEnabled);

  checkpoint("done");
} catch (e) {
  console.error(`\nERROR: ${e?.message ?? String(e)}`);
  console.error(`Landed on: ${page.url()}`);
  failures++;
} finally {
  await context.close().catch(() => {});
}

console.log(failures === 0 ? "\nD1 push handoff: ALL PASS" : `\n D1 push handoff: ${failures} FAILURE(S)`);
process.exitCode = failures ? 1 : 0;
