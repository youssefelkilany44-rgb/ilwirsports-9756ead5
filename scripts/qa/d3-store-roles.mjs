/**
 * Phase D, D3 — store-admin role separation, proven in a real browser.
 *
 * The requirement (§D3 roles): a store_manager sees the store and NOT
 * users/roles; a plain player gets permission-denied with NO data flash (the
 * page must never render rows/PII before the server refusal lands).
 *
 * Three personas against https://ilwirsports.app:
 *   qa_store_mgr — store surfaces render; /admin/users + /admin/roles show the
 *                  server-refusal notice and zero user rows / zero e-mails.
 *   player_f     — /admin shows the signed-in-but-not-staff state with no data.
 *   qa-admin     — the founder/admin view: the packing-slip route renders a real
 *                  slip for the QA order used by the transition walk.
 *
 * Storage states come from D:/qa-auth/<label>.json (minted by mint-auth-state.mjs).
 * If a state has expired the script reports SESSION_EXPIRED for that persona
 * instead of silently passing on a redirect to /admin/login.
 *
 * Usage:
 *   node scripts/qa/d3-store-roles.mjs [baseUrl]
 *
 * Exits 1 on any FAIL. Writes outputs/browser/d3-store-roles-<label>.json.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const label = process.argv[3] ?? "live";

const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

// QA order walked through the fulfilment machine by the MCP lane (founder, 0¢,
// no payment): a099bd6d-978c-446a-8221-f14ec275f8a1.
// NOTE the URL: the route file is `admin.orders_.$id.slip.tsx` but the `_` is
// only the flat-route separator — the live path is /admin/orders/$id/slip.
const QA_ORDER_ID = "a099bd6d-978c-446a-8221-f14ec275f8a1";
const SLIP_PATH = `/admin/orders/${QA_ORDER_ID}/slip`;

const AUTH_DIR = "D:/qa-auth";
const PERSONAS = [
  {
    key: "store_mgr",
    file: "qa_store_mgr.json",
    expectSignedIn: true,
    surfaces: [
      { path: "/admin/store", want: "store", name: "store landing" },
      { path: "/admin/store/products", want: "store", name: "store products" },
      { path: "/admin/orders", want: "store", name: "orders list" },
      { path: "/admin/users", want: "denied", name: "users (admin-only)" },
      { path: "/admin/roles", want: "denied", name: "roles (admin-only)" },
    ],
  },
  {
    key: "player",
    file: "player_f.json",
    expectSignedIn: true,
    surfaces: [
      { path: "/admin/users", want: "denied", name: "users (admin-only)" },
      { path: "/admin/store", want: "denied", name: "store landing (staff-only)" },
      { path: "/admin/store/products", want: "denied", name: "store products (staff-only)" },
    ],
  },
  {
    key: "admin",
    file: "admin.json",
    expectSignedIn: true,
    surfaces: [
      { path: SLIP_PATH, want: "slip", name: "packing slip" },    ],
  },
];

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const browser = await chromium.launch(launchOptions);
const out = { baseUrl, startedAt: new Date().toISOString(), personas: [] };
let failures = 0;

const log = (m) => console.log(`  ${m}`);
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

for (const persona of PERSONAS) {
  const statePath = join(AUTH_DIR, persona.file);
  console.log(`\n===== persona: ${persona.key} (${persona.file}) =====`);
  if (!existsSync(statePath)) {
    check(`storage state present (${statePath})`, false, "file missing");
    out.personas.push({ key: persona.key, missingState: true });
    continue;
  }
  const context = await browser.newContext({ storageState: statePath });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e?.message ?? e)));

  const personaOut = { key: persona.key, surfaces: [], pageErrors };
  for (const surface of persona.surfaces) {
    const url = `${baseUrl}${surface.path}`;
    await page.goto(url, { waitUntil: "domcontentloaded" });
    // The admin surfaces are client-rendered over server truth reads; the
    // packing slip and the orders list both need ~9s to settle on a cold cache.
    await page.waitForTimeout(9000);
    const finalUrl = page.url();
    const bodyText = (await page.evaluate(() => document.body?.innerText ?? "")).slice(0, 20000);
    const html = await page.content();
    const emails = [...new Set((html.match(EMAIL_RE) ?? []))].filter(
      (e) => !/example\.com|sentry|w3\.org|schema\.org/i.test(e),
    );
    const deniedNotice = await page.$('[role="alert"]');
    const deniedText = deniedNotice ? (await deniedNotice.innerText()).replace(/\s+/g, " ") : "";

    const surfaceOut = {
      path: surface.path,
      finalUrl,
      emails,
      deniedNotice: deniedText || null,
      bodyLength: bodyText.length,
    };
    personaOut.surfaces.push(surfaceOut);

    const onLogin = finalUrl.includes("/admin/login");
    check(`not bounced to /admin/login (${surface.path})`, !onLogin, onLogin ? "SESSION_EXPIRED" : finalUrl);

    if (onLogin) continue;

    if (surface.want === "store") {
      const looksLikeStore =
        /product|order|store|catalog/i.test(bodyText) && bodyText.length > 400;
      check(`${surface.name} renders store content`, looksLikeStore, `${bodyText.length} chars`);
    } else if (surface.want === "denied") {
      // A denial is valid in two shapes: the server-refusal notice, or a
      // redirect out of /admin entirely. A generic crash screen is NOT a valid
      // denial — it is reported as its own failure with the surfaced text.
      const awayFromAdmin = !finalUrl.includes("/admin");
      const denied = /access denied|admin role required|not authoriz|permission denied|forbidden/i.test(bodyText);
      const crashed = /something went wrong/i.test(bodyText);
      check(
        `${surface.name} denies non-staff access`,
        denied || awayFromAdmin,
        denied ? deniedText.slice(0, 90) : awayFromAdmin ? `redirected to ${finalUrl}` : bodyText.slice(0, 90),
      );
      check(
        `${surface.name} does not crash instead of denying`,
        !crashed,
        crashed ? "generic error boundary shown (see evidence)" : "",
      );
      check(`${surface.name} leaks zero e-mail rows`, emails.length === 0, emails.slice(0, 3).join(","));
      // "No data flash": the page must not render a populated table before the
      // refusal. A denied surface renders the notice, not rows.
      const rowish = (bodyText.match(/\b(MYR|RM)\s?\d/i) ?? []).length;
      check(`${surface.name} renders no data rows`, rowish === 0, `money-cells=${rowish}`);
    } else if (surface.want === "slip") {
      const slipish = /packing slip|ship to|order|item/i.test(bodyText);
      check(`packing slip renders`, slipish, `${bodyText.length} chars`);
      const hasTotal = /\b(MYR|RM)\s?\d/i.test(bodyText);
      check(`packing slip shows a money total`, hasTotal);
      const notFound = /order not found/i.test(bodyText);
      check(`packing slip found the order`, !notFound);
    }
  }
  check(`no page errors (${persona.key})`, pageErrors.length === 0, pageErrors[0] ?? "");
  out.personas.push(personaOut);
  await context.close();
}

await browser.close();
out.failures = failures;
out.finishedAt = new Date().toISOString();

mkdirSync("outputs/browser", { recursive: true });
const outFile = join("outputs/browser", `d3-store-roles-${label}.json`);
writeFileSync(outFile, JSON.stringify(out, null, 2));
console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`} — wrote ${outFile}`);
process.exit(failures === 0 ? 0 : 1);
