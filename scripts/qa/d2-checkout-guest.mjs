/**
 * Phase D, D2 step 5 (guest half) — guest checkout of the physical preorder on
 * https://ilwirsports.app.
 *
 * Guest path (spec 016 FR-016-03): the PDP express-add lands on
 * /checkout/guest?variant=…&qty=1&slug=…&draft=… — no account cart.
 * Checks: form validation (Malaysian postcode), promo apply, then "Continue to
 * secure payment" must open the HitPay drop-in on a SANDBOX host. The run stops
 * at the drop-in: no card, no password, nothing typed inside HitPay.
 *
 * Usage:
 *   node scripts/qa/d2-checkout-guest.mjs [baseUrl]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const PROMO = process.env.QA_PROMO ?? "TSTBOT10";

const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext();
const page = await context.newPage();
const pageErrors = [];
const iframes = [];
page.on("pageerror", (e) => pageErrors.push(String(e?.message ?? e)));
page.on("framenavigated", (f) => { if (f !== page.mainFrame()) iframes.push(f.url()); });

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};
const settle = (ms = 900) => page.waitForTimeout(ms);
const money = (t) => Array.from(String(t ?? "").matchAll(/MYR\s?([\d,]+\.\d{2})/g)).map((m) => m[1]);
const bodyText = () => page.evaluate(() => document.body.innerText);
const result = { page_errors: pageErrors };

console.log("== Guest: PDP flagship → express → /checkout/guest ==");
await page.goto(`${baseUrl}/product/ilwir-obsidian-energy`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="pdp-loading"], [data-testid="pdp-success"]', { state: "attached", timeout: 90000 });
await page.waitForFunction(() => !document.querySelector('[data-testid="pdp-loading"]'), undefined, { timeout: 90000 });
await page.click('[data-tier="signal-jersey"]');
await settle(400);
await page.getByRole("button", { name: "M", exact: true }).first().click();
await settle(300);
await page.getByRole("button", { name: "Standard", exact: true }).first().click();
await settle(700);
const cta = page.locator('[data-testid="pdp-primary-cta"]').first();
let enabled = false;
for (let i = 0; i < 25 && !enabled; i++) { enabled = await cta.isEnabled(); if (!enabled) await settle(400); }
check("guest PDP CTA enabled (preorder express)", enabled, (await cta.textContent())?.trim());
await cta.click();
await page.waitForURL(/\/checkout\/guest/, { timeout: 25000 }).catch(() => {});
check("express add lands on /checkout/guest", /\/checkout\/guest/.test(page.url()), page.url());
result.landed_url = page.url();

await page.waitForSelector("#guest-email", { state: "visible", timeout: 30000 });
await settle(1200);
const startMoney = money(await bodyText());
result.start_money = startMoney;
console.log(`  INFO · guest checkout money tokens: ${JSON.stringify(startMoney)}`);

console.log("\n== Form validation: bad postcode, then a valid Malaysian address ==");
await page.fill("#guest-email", "qa.guest.d2@ilwirsports.app");
await page.fill("#guest-name", "QA Guest D2");
await page.fill("#guest-phone", "+60123456780");
await page.fill("#guest-address", "12 Jalan Duta, Bukit Damansara");
await page.fill("#guest-city", "Kuala Lumpur");
await page.fill("#guest-postcode", "abc");
await page.locator('form button[type="submit"]').first().click();
await settle(2500);
const invalidText = await bodyText();
const postcodeComplaint = /postcode|poskod|5[- ]?digit/i.test(invalidText);
check("invalid postcode is refused with copy (not a crash)", postcodeComplaint && page.url().includes("/checkout/guest"),
  page.url().includes("/checkout/guest") ? "stayed on the form" : `navigated to ${page.url()}`);
await page.fill("#guest-postcode", "50490");
await settle(600);

console.log("\n== Promo ==");
const reward = page.locator("#guest-reward");
if (await reward.count()) {
  await reward.fill(PROMO);
  await page.getByRole("button", { name: /^Apply$/ }).first().click();
  await settle(3000);
  const afterPromo = await bodyText();
  const applied = new RegExp(PROMO, "i").test(afterPromo);
  check(`promo ${PROMO} applies on guest checkout`, applied, "");
  result.after_promo_money = money(afterPromo);
  console.log(`  INFO · money after promo: ${JSON.stringify(result.after_promo_money)}`);
} else {
  check("guest promo input exists", false);
}

console.log("\n== Continue to secure payment → sandbox drop-in ==");
await page.locator('form button[type="submit"]').first().click();
await settle(6000);
const frameSrcs = await page.evaluate(() =>
  Array.from(document.querySelectorAll("iframe")).map((f) => f.getAttribute("src") ?? "").filter(Boolean));
const allFrames = Array.from(new Set([...frameSrcs, ...iframes]));
result.frames = allFrames;
const sandboxFrame = allFrames.find((u) => /sandbox/i.test(u));
const liveFrame = allFrames.find((u) => /hit-pay\.com/i.test(u) && !/sandbox/i.test(u));
check("HitPay drop-in loads a SANDBOX host", !!sandboxFrame, sandboxFrame ?? JSON.stringify(allFrames));
check("no LIVE HitPay host", !liveFrame, liveFrame ?? "none");
console.log("  INFO · stopping at the drop-in boundary — no card entry.");

result.failures = failures;
result.captured_at = new Date().toISOString();
const outDir = join(process.cwd(), "outputs", "browser");
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, "d2-checkout-guest.json");
writeFileSync(outFile, JSON.stringify(result, null, 2));
console.log(`\nEvidence: ${outFile}`);
console.log(pageErrors.length ? `PAGE ERRORS: ${JSON.stringify(pageErrors)}` : "No page errors.");
console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL PASS");
await browser.close();
process.exit(failures ? 1 : 0);
