/**
 * Phase D, D1 — live category-join checks on https://ilwirsports.app/sessions/futsal-5v5-rsx
 * (the MEN ONLY session). Drives the real UI with a minted state; DB rows are
 * verified separately through the admin read tools.
 *
 * Usage:
 *   node scripts/qa/d1-join-check.mjs <label> <mismatch|pick-male>
 *
 * mismatch  (player_f, gender=female): tap Join → dua confirm → expect the
 *           category sheet in MISMATCH stage ("This session isn't in your
 *           category"), close it, and confirm no join happened.
 * pick-male (player_nocat, gender=null): tap Join → dua confirm → expect the
 *           sheet in PICK stage → tap Men → the route re-runs the join.
 * phone-required (a player with no phone): tap Join → dua confirm → the
 *           add-phone sheet opens FIRST (PHONE_REQUIRED precedes the category
 *           check in join_session). Save the number, tap "Join now" in the
 *           same sheet, then the category sheet opens — pick Men → joined.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const [label, mode] = process.argv.slice(2);
if (!/^[a-z0-9_-]{2,32}$/i.test(label ?? "") || !["mismatch", "pick-male", "phone-required"].includes(mode ?? "")) {
  console.error("Usage: node scripts/qa/d1-join-check.mjs <label> <mismatch|pick-male|phone-required>");
  process.exit(2);
}

const SESSION_URL = "https://ilwirsports.app/sessions/8e138526-f7ee-4207-ad18-82e8e2081f7c";
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: `${process.env.QA_AUTH_DIR ?? "D:/qa-auth"}/${label}.json` });
const page = await context.newPage();

const log = (m) => console.log(`  ${m}`);
let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

try {
  console.log(`\nD1 join check: label=${label} mode=${mode}`);
  await page.goto(SESSION_URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);

  const cta = await page.$('button:has-text("Join session")');
  check("Join session CTA visible", !!cta);
  if (!cta) throw new Error("no join CTA");
  await cta.click();

  // Dua modal gate: confirm if it appears.
  const ameen = await page.$('button:has-text("Ameen")');
  if (ameen) {
    await ameen.click();
    log("confirmed the dua gate");
  }
  await page.waitForTimeout(3000);

  // A player with NO phone hits PHONE_REQUIRED before CATEGORY_RESTRICTED —
  // the add-phone sheet opens directly (verified live 2026-10-20). Fill the
  // number, save, tap "Join now" in the same sheet, and the category sheet
  // takes over from there.
  const phoneSheetFirst = await page.$('[data-testid="add-phone-sheet"]');
  if (phoneSheetFirst && mode === "phone-required") {
    check("add-phone sheet opened (PHONE_REQUIRED, before the category check)", true);
    await page.fill('[data-testid="add-phone-input"]', "+60198765432");
    await page.click('[data-testid="add-phone-save"]');
    log("saved the phone in-sheet");
    const joinNow = await page
      .waitForSelector('[data-testid="add-phone-join-now"]', { timeout: 15000 })
      .catch(() => null);
    check("saved stage keeps the player on-page with a Join now button", !!joinNow);
    const savedValue = await page.$('[data-testid="add-phone-saved-value"]');
    check("saved number rendered from the server response", !!savedValue);
    if (joinNow) await joinNow.click();
    log('tapped "Join now"');
    await page.waitForTimeout(8000);
  }

  const sheet = await page.$('[data-testid="set-category-sheet"]');
  check("category sheet opened", !!sheet);
  if (!sheet) {
    const body = (await page.evaluate(() => document.body.innerText)).slice(0, 300);
    log(`page text: ${body}`);
    throw new Error("sheet did not open");
  }

  const sheetState = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="set-category-sheet"]');
    const title = el?.querySelector("h2, [role='heading']")?.textContent ?? "";
    const hasMale = !!document.querySelector('[data-testid="set-category-male"]');
    const hasFemale = !!document.querySelector('[data-testid="set-category-female"]');
    return { title: title.trim(), hasMale, hasFemale };
  });

  if (mode === "mismatch") {
    check("sheet shows the mismatch title", /isn't in your category/i.test(sheetState.title), sheetState.title);
    check("no category buttons in mismatch stage", !sheetState.hasMale && !sheetState.hasFemale);
    const close = await page.$('[data-testid="set-category-sheet"] button:has-text("Got it")');
    if (close) await close.click();
    await page.waitForTimeout(1500);
    const stillThere = await page.$('[data-testid="set-category-sheet"]');
    check("sheet closed cleanly", !stillThere);
    const joined = await page.evaluate(() => /you'?re in|check-?in|qr/i.test(document.body.innerText));
    check("no joined state on the page", !joined);
  } else {
    check("sheet offers the category pick", sheetState.hasMale && sheetState.hasFemale);
    await page.click('[data-testid="set-category-male"]');
    log("tapped Men");
    await page.waitForTimeout(6000);
    const after = await page.evaluate(() => ({
      sheet: !!document.querySelector('[data-testid="set-category-sheet"]'),
      phoneSheet: !!document.querySelector('[data-testid="add-phone-sheet"]'),
      text: document.body.innerText.slice(0, 400),
    }));
    check("category sheet closed after saving", !after.sheet);
    if (mode === "phone-required") {
      const joined = await page.evaluate(() => /leave session|you'?re in|check-?in|receipt/i.test(document.body.innerText));
      check("player landed in a joined state after phone + category", joined, after.text.replace(/\n+/g, " ").slice(0, 160));
    } else {
      log(`page text after: ${after.text.replace(/\n+/g, " | ").slice(0, 300)}`);
    }
  }
} catch (e) {
  console.error(`\nERROR: ${e?.message ?? String(e)}`);
  console.error(`Landed on: ${page.url()}`);
  failures++;
} finally {
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
}

console.log(failures === 0 ? "\nD1 join check: ALL PASS" : `\nD1 join check: ${failures} FAILURE(S)`);
process.exitCode = failures ? 1 : 0;
