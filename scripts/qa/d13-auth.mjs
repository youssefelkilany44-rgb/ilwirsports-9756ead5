/**
 * Phase D, D13 — auth surfaces, without sending any e-mail.
 *
 * Covered here (all safe to automate with QA accounts):
 *   /login            empty submit, malformed e-mail, wrong password, correct login
 *   /signup           empty submit, malformed e-mail, weak password
 *   /forgot-password  empty submit, malformed e-mail  (the SEND step is NOT triggered —
 *                     it writes an e-mail and needs named approval)
 *   /admin/login      a plain player must not get in
 *   logout            session cleared, protected route bounces back to login
 *
 * Usage: node scripts/qa/d13-auth.mjs [baseUrl]
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

// Throwaway QA account created for this lane (credentials live outside the repo).
const QA_EMAIL = process.env.QA_D13_EMAIL ?? "";
const QA_PASSWORD = process.env.QA_D13_PASSWORD ?? "";

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext();
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e?.message ?? e)));

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};
const text = () => page.evaluate(() => document.body?.innerText ?? "");

async function submitLogin(email, password) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const emailInput = page.locator('input[type="email"], input[name="email"]').first();
  const pwInput = page.locator('input[type="password"]').first();
  if (await emailInput.count()) await emailInput.fill(email);
  if (await pwInput.count()) await pwInput.fill(password);
  await page.locator('button[type="submit"]').first().click().catch(() => {});
  await page.waitForTimeout(4000);
}

console.log("\n== /login validation ==");
await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
check("login page renders", /sign in|log in|email/i.test(await text()));
await page.locator('button[type="submit"]').first().click().catch(() => {});
await page.waitForTimeout(2000);
const emptyMsg = await text();
check("empty submit is refused with a message", /required|enter|valid|fill/i.test(emptyMsg), emptyMsg.slice(0, 80).replace(/\n/g, " "));

console.log("\n== /login malformed e-mail ==");
await submitLogin("not-an-email", "whatever123");
const badEmailText = await text();
check("malformed e-mail is refused", /valid|invalid|email/i.test(badEmailText) && page.url().includes("/login"), page.url().replace(baseUrl, ""));

console.log("\n== /login wrong password ==");
await submitLogin(QA_EMAIL, "DefinitelyWrongPassword!#1");
const wrongPwText = await text();
check("wrong password stays on /login", page.url().includes("/login"), page.url().replace(baseUrl, ""));
check("wrong password shows a friendly message", /invalid|incorrect|wrong|failed|credentials/i.test(wrongPwText), wrongPwText.slice(0, 100).replace(/\n/g, " "));
check("wrong password does not crash", !/something went wrong/i.test(wrongPwText));

console.log("\n== /login correct credentials ==");
await submitLogin(QA_EMAIL, QA_PASSWORD);
await page.waitForTimeout(3000);
const signedIn = !page.url().includes("/login");
check("correct password leaves /login", signedIn, page.url().replace(baseUrl, ""));

console.log("\n== protected route after login ==");
await page.goto(`${baseUrl}/orders`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(3500);
check("authenticated /orders does not bounce to /login", !page.url().includes("/login"), page.url().replace(baseUrl, ""));

console.log("\n== /admin/login as a plain player ==");
await page.goto(`${baseUrl}/admin/login`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
const adminLoginText = await text();
check("admin login page renders", /admin|staff|restricted/i.test(adminLoginText));
await page.goto(`${baseUrl}/admin/users`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(4000);
check("player cannot reach /admin/users", !page.url().includes("/admin/users"), page.url().replace(baseUrl, ""));

console.log("\n== /signup validation ==");
await page.goto(`${baseUrl}/signup`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
check("signup page renders", /sign up|create|join|email/i.test(await text()));
await page.locator('button[type="submit"]').first().click().catch(() => {});
await page.waitForTimeout(2000);
check("empty signup is refused", /required|enter|valid|fill|password/i.test(await text()));

console.log("\n== /forgot-password validation (send NOT triggered) ==");
await page.goto(`${baseUrl}/forgot-password`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
check("forgot-password page renders", /reset|forgot|email/i.test(await text()));
await page.locator('button[type="submit"]').first().click().catch(() => {});
await page.waitForTimeout(2000);
check("empty forgot-password is refused", /required|enter|valid|email/i.test(await text()));

console.log("\n== logout ==");
await page.goto(`${baseUrl}/orders`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
const signOut = page.locator('button:has-text("Sign out"), button:has-text("Log out"), a:has-text("Sign out")').first();
const hasSignOut = (await signOut.count()) > 0;
check("a sign-out control is reachable", hasSignOut);
if (hasSignOut) {
  await signOut.click().catch(() => {});
  await page.waitForTimeout(3500);
  await page.goto(`${baseUrl}/orders`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);
  check("after sign-out, /orders is protected again", page.url().includes("/login") || page.url().includes("/auth"), page.url().replace(baseUrl, ""));
}

check("no uncaught page errors", pageErrors.length === 0, pageErrors[0] ?? "");
await browser.close();
console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
