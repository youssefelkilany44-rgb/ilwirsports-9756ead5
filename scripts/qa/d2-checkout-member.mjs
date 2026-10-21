/**
 * Phase D, D2 steps 4/5/8 + D2a (member columns) — signed-in checkout on
 * https://ilwirsports.app for one QA tier account.
 *
 * Journey: clean bag → PDP power-up (Ascend RM29) → add to bag → cart total →
 * checkout (name + phone; digital lines carry no address) → optional promo
 * (ILWIR10) → "Continue to payment" → "Pay securely" → the HitPay drop-in
 * iframe must be a SANDBOX host. The run STOPS at the iframe: no card number,
 * no password, no form fields inside HitPay are ever touched (standing law:
 * sandbox only, agents never type cards).
 *
 * Captures the same number from every surface (PDP price, cart line, checkout
 * summary, quote snapshot via the DB check afterwards) so they can be compared.
 *
 * Usage:
 *   node scripts/qa/d2-checkout-member.mjs <label> [promo|nopromo] [baseUrl]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const label = process.argv[2] ?? "qa_buyer_free";
const usePromo = (process.argv[3] ?? "nopromo") === "promo";
const baseUrl = (process.argv[4] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const stateFile = join(process.env.QA_AUTH_DIR ?? "D:/qa-auth", `${label}.json`);
const PROMO = process.env.QA_PROMO ?? "ILWIR10";
const BAD_PROMO = process.env.QA_BAD_PROMO ?? "NOPE-9X9";

const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;
if (!existsSync(stateFile)) { console.error(`No minted state at ${stateFile}`); process.exit(2); }

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: stateFile });
const page = await context.newPage();
const pageErrors = [];
const iframes = [];
page.on("pageerror", (e) => pageErrors.push(String(e?.message ?? e)));
page.on("framenavigated", (f) => { if (f !== page.mainFrame()) iframes.push(f.url()); });

const log = (m) => console.log(`  ${m}`);
let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};
const settle = (ms = 900) => page.waitForTimeout(ms);
const money = (t) => Array.from(String(t ?? "").matchAll(/MYR\s?([\d,]+\.\d{2})/g)).map((m) => m[1]);
const bodyText = () => page.evaluate(() => document.body.innerText);

const result = { label, promo: usePromo ? PROMO : null, pdp: {}, cart: {}, checkout: {}, embed: {}, page_errors: pageErrors };

console.log(`== ${label}${usePromo ? " (with promo)" : " (no promo)"}: PDP power-up ==`);
await page.goto(`${baseUrl}/cart`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="cart-success"], [data-testid="cart-empty"], [data-testid="cart-empty-container"]', { state: "attached", timeout: 30000 });
const clear = page.getByRole("button", { name: "Clear bag" });
if (await clear.count()) { await clear.first().click({ timeout: 8000 }).catch(() => {}); await settle(1500); }

await page.goto(`${baseUrl}/product/ascend-2x-xp-7-days`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="pdp-loading"], [data-testid="pdp-success"]', { state: "attached", timeout: 90000 });
await page.waitForFunction(() => !document.querySelector('[data-testid="pdp-loading"]'), undefined, { timeout: 90000 });
await settle(1500);
// The member quote (membership + welcome eligibility) can land a few seconds
// after the PDP paints; wait for the effective price block before reading.
for (let i = 0; i < 12; i++) {
  const has = await page.$('[data-testid="pdp-effective-price"]');
  if (has) break;
  await settle(800);
}
const pdpText = await page.evaluate(() => {
  const eff = document.querySelector('[data-testid="pdp-effective-price"]');
  const plain = document.querySelector('[data-testid="pdp-price"]');
  return { price: (eff ?? plain)?.textContent?.trim() ?? null, effective: !!eff };
});
result.pdp = pdpText;
check("PDP shows a price", /MYR/.test(pdpText.price ?? ""), JSON.stringify(pdpText.price));
console.log(`  INFO · PDP price block: ${JSON.stringify(pdpText.price)}`);

const cta = page.locator('[data-testid="pdp-primary-cta"]').first();
await cta.waitFor({ state: "visible", timeout: 10000 });
let enabled = false;
for (let i = 0; i < 25 && !enabled; i++) { enabled = await cta.isEnabled(); if (!enabled) await settle(400); }
check("signed-in member can add the power-up", enabled, (await cta.textContent())?.trim());
await cta.click();
await settle(2000);

console.log("\n== Cart ==");
await page.goto(`${baseUrl}/cart`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="cart-success"]', { state: "attached", timeout: 30000 });
await settle(1800);
// Wait for the quote summary to price the line (not just the list price).
for (let i = 0; i < 10; i++) {
  const txt = await bodyText();
  if (money(txt).length >= 3) break;
  await settle(800);
}
const cartTxt = await bodyText();
result.cart.money = money(cartTxt);
result.cart.text = cartTxt.slice(0, 700);
check("cart holds the power-up", /Ascend/i.test(cartTxt));
console.log(`  INFO · cart money tokens: ${JSON.stringify(result.cart.money)}`);

console.log("\n== Checkout ==");
await page.getByRole("button", { name: /Secure checkout/i }).first().click({ timeout: 10000 }).catch(async () => {
  await page.goto(`${baseUrl}/checkout`, { waitUntil: "domcontentloaded" });
});
await page.waitForSelector('[data-testid="checkout-success"], [data-testid="checkout-restricted"], [data-testid="checkout-empty"]', { state: "attached", timeout: 45000 });
await settle(1500);
const restricted = await page.$('[data-testid="checkout-restricted"]');
check("checkout opens for the signed-in member", restricted === null);

// Name + phone (digital line → no address fields).
const nameInput = page.locator("#shipping_name");
if (await nameInput.count()) {
  await nameInput.fill("QA Buyer " + label);
  await page.locator("#shipping_phone").fill("+60123456789");
}
await settle(800);
const beforeTxt = await bodyText();
result.checkout.before = money(beforeTxt);
console.log(`  INFO · checkout money tokens (before promo): ${JSON.stringify(result.checkout.before)}`);

if (usePromo) {
  console.log("\n== Promo: invalid then valid ==");
  const reward = page.locator("#reward");
  await reward.fill(BAD_PROMO);
  await page.getByRole("button", { name: /^Apply$/ }).first().click();
  await settle(2500);
  const badErr = await page.evaluate(() => {
    const el = document.querySelector("#reward-error");
    return el ? (el.textContent ?? "").trim() : null;
  });
  check("invalid promo shows a friendly message (not a raw code)", !!badErr && !/^[A-Z_]+$/.test(badErr), JSON.stringify(badErr));
  result.checkout.badPromoError = badErr;

  await reward.fill(PROMO);
  await page.getByRole("button", { name: /^Apply$/ }).first().click();
  await settle(3000);
  const applied = await bodyText();
  check(`valid promo ${PROMO} applies`, new RegExp(PROMO, "i").test(applied) && /applied|active/i.test(applied), "");
  result.checkout.afterPromo = money(applied);
  console.log(`  INFO · checkout money tokens (after promo): ${JSON.stringify(result.checkout.afterPromo)}`);
}

console.log("\n== Continue to payment → sandbox drop-in ==");
await page.getByRole("button", { name: /Continue to payment/i }).first().click({ timeout: 15000 }).catch(async () => {
  await page.locator('button[type="submit"]').first().click();
});
await settle(4000);
const payBtn = page.getByRole("button", { name: /Pay securely/i }).first();
const hasPay = await payBtn.count();
check("pay step reached (Pay securely visible)", hasPay > 0);
if (hasPay) {
  await payBtn.click();
  await settle(7000);
}
const frameSrcs = await page.evaluate(() =>
  Array.from(document.querySelectorAll("iframe")).map((f) => f.getAttribute("src") ?? "").filter(Boolean));
const allFrames = Array.from(new Set([...frameSrcs, ...iframes]));
result.embed.frames = allFrames;
const sandboxFrame = allFrames.find((u) => /sandbox/i.test(u));
const liveFrame = allFrames.find((u) => /(^https:\/\/api\.hit-pay\.com|^https:\/\/[a-z.]*hit-pay\.com)/i.test(u) && !/sandbox/i.test(u));
check("HitPay drop-in loads a SANDBOX host", !!sandboxFrame, sandboxFrame ?? `frames=${JSON.stringify(allFrames)}`);
check("no LIVE HitPay host anywhere in the page", !liveFrame, liveFrame ?? "none");
if (sandboxFrame) {
  const host = (() => { try { return new URL(sandboxFrame).host; } catch { return sandboxFrame; } })();
  result.embed.host = host;
  check("sandbox host is *.sandbox.hit-pay.com", /sandbox\.hit-pay\.com$/.test(host), host);
}
// Boundary: we never type anything into the payment frame.
console.log("  INFO · stopping at the drop-in boundary — no card entry, no HitPay form fields touched.");

result.failures = failures;
result.captured_at = new Date().toISOString();
const outDir = join(process.cwd(), "outputs", "browser");
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, `d2-checkout-member-${label}${usePromo ? "-promo" : ""}.json`);
writeFileSync(outFile, JSON.stringify(result, null, 2));
console.log(`\nEvidence: ${outFile}`);
console.log(pageErrors.length ? `PAGE ERRORS: ${JSON.stringify(pageErrors)}` : "No page errors.");
console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL PASS");
await browser.close();
process.exit(failures ? 1 : 0);
