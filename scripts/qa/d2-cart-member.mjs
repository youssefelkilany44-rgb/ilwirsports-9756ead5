/**
 * Phase D, D2 step 3 (member side) — cart truth on https://ilwirsports.app.
 *
 * Signed in via a minted QA state (default qa_buyer_free). The preorder
 * flagship is an EXPRESS add (PDP "Buy now" lands on /cart with the line in
 * the bag), which is also the member entry into the cart surface:
 *   clean start → add ×1 → raise ×5 → refresh survives → PDP stepper caps at
 *   20 → quantity > 100 refused politely by the server quote (never a crash)
 *   → remove → empty state. The bag is left empty.
 *
 * Usage:
 *   node scripts/qa/d2-cart-member.mjs [label] [baseUrl]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const label = process.argv[2] ?? "qa_buyer_free";
const baseUrl = (process.argv[3] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const stateFile = join(process.env.QA_AUTH_DIR ?? "D:/qa-auth", `${label}.json`);

const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;
if (!existsSync(stateFile)) {
  console.error(`No minted state at ${stateFile}`);
  process.exit(2);
}

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: stateFile });
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e?.message ?? e)));

const log = (m) => console.log(`  ${m}`);
let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};
const settle = (ms = 900) => page.waitForTimeout(ms);

async function openCart() {
  await page.goto(`${baseUrl}/cart`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cart-success"], [data-testid="cart-empty"], [data-testid="cart-empty-container"], [data-testid="cart-failed"]', { state: "attached", timeout: 30000 });
  await settle(1200);
}

async function lineQty() {
  return page.evaluate(() => {
    const row = document.querySelector('[data-testid="cart-success"]');
    if (!row) return null;
    const dec = row.querySelector('button[aria-label^="Decrease"]');
    const span = dec?.parentElement?.querySelector("span");
    const n = Number(span?.textContent?.trim());
    return Number.isFinite(n) ? n : null;
  });
}

async function clearCart() {
  // "Clear bag" empties the bag in one server action.
  const clear = page.getByRole("button", { name: "Clear bag" });
  if (await clear.count()) {
    await clear.first().click({ timeout: 8000 }).catch(() => {});
    await settle(1600);
  }
  for (let i = 0; i < 4; i++) {
    const remove = page.locator('button[aria-label^="Remove item"]').first();
    if (!(await remove.count())) break;
    await remove.click({ timeout: 8000 }).catch(() => {});
    await settle(1600);
  }
  const empty = await page.$('[data-testid="cart-empty"], [data-testid="cart-empty-container"]');
  return empty !== null;
}

async function expressAddFlagship() {
  await page.goto(`${baseUrl}/product/ilwir-obsidian-energy`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="pdp-loading"], [data-testid="pdp-success"], [data-testid="pdp-failed"], [data-testid="pdp-empty"]', { state: "attached", timeout: 90000 });
  await page.waitForFunction(() => !document.querySelector('[data-testid="pdp-loading"]'), undefined, { timeout: 90000 });
  await page.waitForSelector('[data-testid="pdp-success"]', { state: "attached", timeout: 30000 });
  await page.click('[data-tier="signal-jersey"]');
  await settle(400);
  await page.getByRole("button", { name: "M", exact: true }).first().click();
  await settle(300);
  await page.getByRole("button", { name: "Standard", exact: true }).first().click();
  await settle(700);
  const cta = page.locator('[data-testid="pdp-primary-cta"]').first();
  await cta.waitFor({ state: "visible", timeout: 10000 });
  let enabled = false;
  for (let i = 0; i < 25 && !enabled; i++) { enabled = await cta.isEnabled(); if (!enabled) await settle(400); }
  check("PDP CTA enabled after Standard print chosen", enabled, (await cta.textContent())?.trim());
  await cta.click();
  await page.waitForURL(/\/cart/, { timeout: 20000 }).catch(() => {});
  await settle(1500);
}

// Click + until the line quantity reaches `target`. Each click waits for the
// number to actually move (the button is disabled while its mutation is in
// flight, so blind rapid clicks are dropped by design).
async function pumpQuantity(target, budget = 240) {
  const plus = page.locator('button[aria-label^="Increase "]').first();
  let last = await lineQty();
  for (let i = 0; i < budget; i++) {
    if (last !== null && last >= target) return last;
    await plus.click({ timeout: 8000 }).catch(() => {});
    for (let w = 0; w < 24; w++) {
      await settle(300);
      const q = await lineQty();
      if (q !== null && q !== last) { last = q; break; }
      if (w === 23) return q;
    }
  }
  await settle(2000);
  return lineQty();
}

console.log(`== Member (${label}): clean start ==`);
await openCart();
const cleared = await clearCart();
console.log(`  INFO · bag cleared: ${cleared}`);

console.log("\n== Express add flagship → /cart ==");
await expressAddFlagship();
await page.waitForSelector('[data-testid="cart-success"], [data-testid="cart-empty"], [data-testid="cart-empty-container"]', { state: "attached", timeout: 30000 });
await settle(1500);
const t1 = await page.evaluate(() => document.querySelector('[data-testid="cart-success"]')?.textContent ?? "");
check("cart has the jersey line", /ILWIR Obsidian Energy/i.test(t1) && /Signal Jersey/i.test(t1), t1.slice(0, 120).replace(/\s+/g, " "));
check("cart shows MYR 79.00 unit price", /MYR 79\.00/.test(t1), "");
check("line quantity starts at 1", (await lineQty()) === 1, `qty=${await lineQty()}`);

console.log("\n== Quantity ×5 then refresh ==");
const q5 = await pumpQuantity(5);
check("quantity raised to 5", q5 === 5, `qty=${q5}`);
await settle(1200);
const t2 = await page.evaluate(() => document.querySelector('[data-testid="cart-success"]')?.textContent ?? "");
check("line total MYR 395.00 at ×5", /MYR 395\.00/.test(t2), t2.slice(0, 200).replace(/\s+/g, " "));

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="cart-success"]', { state: "attached", timeout: 30000 });
await settle(1500);
check("cart survives refresh (still ×5)", (await lineQty()) === 5, `qty=${await lineQty()}`);

console.log("\n== PDP stepper caps at 20 ==");
await page.goto(`${baseUrl}/product/ilwir-obsidian-energy`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="pdp-loading"], [data-testid="pdp-success"]', { state: "attached", timeout: 90000 });
await page.waitForFunction(() => !document.querySelector('[data-testid="pdp-loading"]'), undefined, { timeout: 90000 });
await page.click('[data-tier="signal-jersey"]');
await settle(300);
await page.getByRole("button", { name: "M", exact: true }).first().click();
await settle(300);
await page.getByRole("button", { name: "Standard", exact: true }).first().click();
await settle(700);
const inc = page.locator('button[aria-label^="Increase "]').first();
await inc.waitFor({ state: "visible", timeout: 10000 });
for (let i = 0; i < 19; i++) { await inc.click({ timeout: 4000 }).catch(() => {}); await settle(100); }
await settle(600);
check("PDP quantity stepper caps at 20 (plus disabled)", await inc.isDisabled());

console.log("\n== Quantity > 100 refused politely (server quote) ==");
await openCart();
await settle(1200);
const qOver = await pumpQuantity(101, 240);
const refusal = await page.evaluate(() => {
  const el = document.querySelector('[data-testid^="cart-quote-refusal-"]');
  return el ? { testid: el.getAttribute("data-testid"), text: (el.textContent ?? "").trim().slice(0, 200) } : null;
});
const t3 = await page.evaluate(() => document.querySelector('[data-testid="cart-success"]')?.textContent ?? "");
check("quantity > 100 refused politely (never a raw crash)",
  refusal !== null || (qOver !== null && qOver <= 100),
  refusal ? `${refusal.testid}: ${refusal.text}` : `qty=${qOver}`);
console.log("  INFO · cart after >100 attempt:", t3.slice(0, 220).replace(/\s+/g, " "));

console.log("\n== Remove → empty state ==");
const clearBtn = page.getByRole("button", { name: "Clear bag" });
if (await clearBtn.count()) {
  await clearBtn.first().click({ timeout: 8000 }).catch(() => {});
} else {
  await page.locator('button[aria-label^="Remove item"]').first().click({ timeout: 8000 }).catch(() => {});
}
await settle(2000);
const emptyVisible = await page.$('[data-testid="cart-empty"], [data-testid="cart-empty-container"]');
check("empty bag state after remove", emptyVisible !== null);

const out = { base_url: baseUrl, user: label, page_errors: pageErrors, failures, captured_at: new Date().toISOString() };
const outDir = join(process.cwd(), "outputs", "browser");
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, `d2-cart-member-${label}.json`);
writeFileSync(outFile, JSON.stringify(out, null, 2));
console.log(`\nEvidence: ${outFile}`);
console.log(pageErrors.length ? `PAGE ERRORS: ${JSON.stringify(pageErrors)}` : "No page errors.");
console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL PASS");
await browser.close();
process.exit(failures ? 1 : 0);
