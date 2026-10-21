/**
 * Phase D, Task 0d — complete /onboarding for a minted QA account.
 *
 * The onboarding wizard collects sports, gender ("How should we address you?" —
 * sets profiles.gender), phone and skill. Phase D needs accounts with a chosen
 * category (player_f = Sister) and accounts that have deliberately NOT finished
 * onboarding. This drives the real wizard; nothing is written behind the UI.
 *
 * Usage:
 *   node scripts/qa/complete-onboarding.mjs <label> <gender> <phone> [baseUrl]
 *
 * <gender> is male|female. <phone> like +60112345678.
 * Prints each step it completes and the final URL; verifies the auth token survived.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const [label, gender, phone] = process.argv.slice(2);
const baseUrl = (process.argv[5] ?? "https://ilwirsports.app").replace(/\/+$/, "");

if (!/^[a-z0-9_-]{2,32}$/i.test(label ?? "") || !["male", "female"].includes(gender ?? "") || !phone) {
  console.error("Usage: node scripts/qa/complete-onboarding.mjs <label> <male|female> <phone> [baseUrl]");
  process.exit(2);
}

const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: `${process.env.QA_AUTH_DIR ?? "D:/qa-auth"}/${label}.json` });
const page = await context.newPage();

console.log(`\nCompleting onboarding for "${label}" (gender=${gender})`);
await page.goto(`${baseUrl}/onboarding`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);

const step = async (what) => console.log(`  ✓ ${what}`);

try {
  // The wizard opens with a welcome carousel ("Step 1 of 6"); click through it
  // until the real Step 1 (sports / gender / phone sections) is on screen.
  for (let i = 0; i < 10; i++) {
    const sportsVisible = await page.$("#onb-section-sports button[aria-pressed]").then(Boolean);
    if (sportsVisible) break;
    const cont = await page.$('button:has-text("Continue")');
    if (!cont) break;
    await cont.click();
    await page.waitForTimeout(900);
  }
  await step("dismissed the welcome carousel");

  // Step 1 — sports: tap the first tile, then the gender, then the phone.
  await page.waitForSelector("#onb-section-sports button[aria-pressed]", { state: "visible", timeout: 20_000 });
  await page.click("#onb-section-sports button[aria-pressed]");
  await step("picked a sport");
  await page.click(gender === "female" ? 'button:has-text("Sister")' : 'button:has-text("Brother")');
  await step(`picked gender ${gender}`);
  await page.fill('input[inputmode="tel"]', phone);
  await step(`phone ${phone}`);
  await page.click('button:has-text("Continue")');
  await step("step 1 → Continue");

  // The indicator is 1-based: 1 welcome · 2 sports/gender/phone · 3 skill ·
  // 4 positions · 5 identity/size · 6 review+FinaleCTA. The profile is only
  // written at the FinaleCTA, so every step must be walked.
  const currentStep = async () => {
    const t = await page.evaluate(() => document.body.innerText.match(/Step (\d) of 6/));
    return t ? Number(t[1]) : null;
  };

  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(1000);
    if (!page.url().includes("/onboarding")) break;
    const s = await currentStep();
    if (s === null) break;

    if (s === 1) {
      await page.click('button:has-text("Continue")');
      await step("welcome → next");
      continue;
    }
    if (s === 3) {
      const radio = await page.$('[role="radiogroup"][aria-label="Select your skill level"] button');
      if (radio) await radio.click();
      await step("skill picked");
    }
    if (s === 4) {
      const pos = await page.$('main button[aria-pressed], main [data-position]');
      if (pos) await pos.click();
      await step("position picked");
    }
    if (s === 5) {
      const size = await page.$('[aria-label="Select your jersey size"] button');
      if (size) await size.click();
      await step("kit size picked");
    }
    if (s === 6) {
      const finale = await page.$('button[aria-label="Bismillah, enter ILWIR"]');
      if (finale) {
        await finale.click();
        await step("FinaleCTA — profile saved");
      }
      await page.waitForTimeout(2500);
      break;
    }
    // Advance when the CTA is enabled (a disabled CTA means the step is incomplete).
    const cont = await page.$('button:has-text("Continue")');
    if (cont) {
      const disabled = await cont.isDisabled();
      if (!disabled) {
        await cont.click();
        await step(`step ${s} → next`);
      } else {
        await step(`step ${s} CTA disabled — retrying`);
      }
    }
  }

  await page.waitForTimeout(2500);
  const finalUrl = page.url();
  const token = await page.evaluate(() => Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k)));
  console.log(`Landed on: ${finalUrl}`);
  console.log(`Auth token still present: ${token ? "yes" : "NO"}`);
  if (!token) process.exitCode = 1;
} catch (e) {
  console.error(`\nFailed: ${e?.message ?? String(e)}`);
  console.error(`Landed on: ${page.url()}`);
  process.exitCode = 1;
} finally {
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
}
