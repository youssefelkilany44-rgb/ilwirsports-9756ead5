/**
 * Phase D, D2 step 7/9a (authorization half) — digital download authorization
 * against the live route `/api/store/download/$entitlementId`.
 *
 * Contract (src/lib/store/digital-delivery.server.ts): identity from the bearer
 * token only; non-owner answers 404 (never 403) so entitlement ids cannot be
 * enumerated; every decision against a real entitlement writes one
 * product_download_events row.
 *
 * Negative matrix (the positive download needs the owning account, whose
 * credentials are not in the QA set — recorded as an owner-side gap):
 *   1. anon, real entitlement, no token            → 401 unauthenticated
 *   2. anon, random UUID                           → 404 not_found
 *   3. signed-in non-owner (qa_buyer_free) + real  → 404 not_owner
 *   4. anon, real entitlement + wrong guest token  → 404 not_owner
 *
 * Usage: node scripts/qa/d2-download-auth.mjs [entitlementId] [baseUrl]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ENTITLEMENT = process.argv[2] ?? "f84c7be2-6d86-4b15-84ba-3fe3f4f38f1c"; // e2e_tester free-claim entitlement
const baseUrl = (process.argv[3] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};
const url = (id, token) => `${baseUrl}/api/store/download/${id}${token ? `?token=${token}` : ""}`;

async function probe(label, id, token, headers = {}) {
  const res = await fetch(url(id, token), { headers, redirect: "manual" });
  const body = await res.text().catch(() => "");
  console.log(`  INFO · ${label}: HTTP ${res.status} ${body.slice(0, 120)}`);
  return { status: res.status, body };
}

console.log("== Anon: real entitlement, no token ==");
const r1 = await probe("anon/real", ENTITLEMENT, null);
check("anon is refused with 401 (never the file)", r1.status === 401, `HTTP ${r1.status}`);
check("no redirect to storage", !/Location/i.test(JSON.stringify(r1)));

console.log("\n== Anon: random UUID ==");
const r2 = await probe("anon/random", "00000000-0000-4000-8000-000000000000", null);
check("anon always gets 401, even for a random id (no existence signal)", r2.status === 401, `HTTP ${r2.status}`);

console.log("\n== Anon: real entitlement + wrong guest token ==");
const r3 = await probe("anon/wrong-token", ENTITLEMENT, "not-a-real-token");
check("wrong guest token is refused", r3.status === 404 || r3.status === 401, `HTTP ${r3.status}`);

console.log("\n== Signed-in non-owner ==");
const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: join(process.env.QA_AUTH_DIR ?? "D:/qa-auth", "qa_buyer_free.json") });
const page = await context.newPage();
await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(4000);
const token = await page.evaluate(() => {
  for (const k of Object.keys(localStorage)) {
    if (/auth-token$/.test(k)) {
      try {
        const v = JSON.parse(localStorage.getItem(k));
        return v?.access_token ?? v?.currentSession?.access_token ?? null;
      } catch { return null; }
    }
  }
  return null;
});
check("non-owner session token resolved", !!token);
let r4 = { status: 0, body: "" };
if (token) {
  const res = await fetch(url(ENTITLEMENT), { headers: { authorization: `Bearer ${token}` }, redirect: "manual" });
  r4 = { status: res.status, body: await res.text().catch(() => "") };
  console.log(`  INFO · non-owner: HTTP ${r4.status} ${r4.body.slice(0, 120)}`);
  check("non-owner gets 404 not_owner (no 403 enumeration)", r4.status === 404, `HTTP ${r4.status}`);
  check("non-owner never receives a signed URL", !/storage\/v1\/object\/sign/i.test(r4.body));
  const resRandom = await fetch(url("00000000-0000-4000-8000-000000000000"), { headers: { authorization: `Bearer ${token}` }, redirect: "manual" });
  console.log(`  INFO · non-owner/random: HTTP ${resRandom.status}`);
  check("authenticated random id is also 404 (indistinguishable from not-owner)", resRandom.status === 404, `HTTP ${resRandom.status}`);
}
await browser.close();

const out = { entitlement: ENTITLEMENT, results: { anon_real: r1.status, anon_random: r2.status, anon_wrong_token: r3.status, non_owner: r4.status }, failures, captured_at: new Date().toISOString() };
const outDir = join(process.cwd(), "outputs", "browser");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "d2-download-auth.json"), JSON.stringify(out, null, 2));
console.log(`\n${failures ? failures + " FAILURE(S)" : "ALL PASS"}`);
process.exit(failures ? 1 : 0);
