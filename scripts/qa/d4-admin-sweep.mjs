/**
 * Phase D, D4 — sweep every admin route in the deployed route tree as the admin
 * persona, plus denied-access checks on the highest-risk admin-only surfaces as
 * store_manager and as a plain player.
 *
 * Route list source: `src/routeTree.gen.ts` (the deployed build's route tree is
 * an ancestor of HEAD; store/admin files were verified identical). Dynamic
 * segments are filled with real ids from the live database so the page renders
 * its populated state where data exists.
 *
 * Output: specs/021-trust-admin-mcp-closure/evidence/phase-d/admin-routes.csv
 * Columns: route,admin_ok,empty_state,error_state,paging,actions_audited,
 *          sm_denied,player_denied,console_errors,notes
 *
 * Honest limits recorded in the CSV itself:
 *  - `paging` and `actions_audited` are text heuristics on the rendered DOM,
 *    not proof that the control works. A page that shows no paging control is
 *    reported as "none"; "n/a" means the surface has no list.
 *  - `sm_denied` / `player_denied` are filled only for the sampled high-risk
 *    routes ("-" elsewhere) — the two personas are expensive (session rotation)
 *    and the role boundary is proven once per surface family, not per route.
 *
 * Usage: node scripts/qa/d4-admin-sweep.mjs [baseUrl] [admin|denied|all]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const phase = process.argv[3] ?? "all";
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const ORDER_ID = "a099bd6d-978c-446a-8221-f14ec275f8a1";
const PRODUCT_ID = "fcab8016-5601-4470-92fe-851983087dfb";
const ARTICLE_ID = "cb6bc333-757f-4c09-a7cb-84b397acf418";
const FLEX_MATCH_ID = "17ddd959-4b43-4bf8-afdb-50de5a00430d";
const LEAGUE_ID = "bba716fc-101d-483b-9dfe-a140c65ab6d7";
const THREAD_ID = "e6d8fefd-28c9-4e76-9366-d88ca47f3205";
const NIL_UUID = "00000000-0000-4000-8000-000000000000";

const SAMPLE = {
  "/admin/articles/$id": `/admin/articles/${ARTICLE_ID}`,
  "/admin/flex-disputes/$matchId": `/admin/flex-disputes/${FLEX_MATCH_ID}`,
  "/admin/invite/$token": "/admin/invite/qa-d4-no-such-token",
  "/admin/leagues/$leagueId": `/admin/leagues/${LEAGUE_ID}`,
  "/admin/notifications/campaigns/$campaignId": `/admin/notifications/campaigns/${NIL_UUID}`,
  "/admin/orders/$id": `/admin/orders/${ORDER_ID}`,
  "/admin/orders_/$id/slip": `/admin/orders/${ORDER_ID}/slip`,
  "/admin/store/audit-events/$productId": `/admin/store/audit-events/${PRODUCT_ID}`,
  "/admin/store/preview/order/$id": `/admin/store/preview/order/${NIL_UUID}`,
  "/admin/store/preview/product/$slug": "/admin/store/preview/product/ilwir-obsidian-energy",
  "/admin/support_/$threadId": `/admin/support/${THREAD_ID}`,
};

/** Highest-risk admin-only surfaces sampled with the two non-admin personas. */
const DENIED_SAMPLE = [
  "/admin/users",
  "/admin/roles",
  "/admin/permissions-test",
  "/admin/authorization-outcomes",
  "/admin/auth-email-diagnostics",
  "/admin/debug-panel",
  "/admin/payments",
  "/admin/audit-log",
  "/admin/client-errors",
  "/admin/dm-security",
  "/admin/xp-audit",
  "/admin/import-verify",
];

function routeList() {
  const tree = readFileSync("src/routeTree.gen.ts", "utf8");
  const ids = [...new Set([...tree.matchAll(/id: '(\/admin[^']*)'/g)].map((m) => m[1]))];
  const urls = [...new Set(ids.map((i) => SAMPLE[i] ?? i).map((u) => (u === "/admin/" ? "/admin" : u)))];
  return urls.sort();
}

const STATE_RE = {
  empty: /no (products|orders|items|results|data|sessions|users|articles|matches|threads|rows)|nothing (here|yet)|empty state|no results found/i,
  error: /something went wrong|we'?ve logged the error|access denied|admin role required|failed to load|could not (load|read)|order not found/i,
  paging: /\bnext\b|\bprevious\b|page \d+ of|cursor|load more|show(ing)? \d+/i,
  actions: /approve|refund|publish|save|delete|revoke|resend|dispatch|resolve|mark (paid|shipped)|suspend|grant/i,
  audit: /audit|trail|history|log/i,
};

async function sweepAdmin(page, urls) {
  const rows = [];
  for (const path of urls) {
    const pageErrors = [];
    const consoleErrors = [];
    const onPageError = (e) => pageErrors.push(String(e?.message ?? e));
    const onConsole = (m) => {
      if (m.type() === "error") consoleErrors.push(m.text().slice(0, 140));
    };
    page.on("pageerror", onPageError);
    page.on("console", onConsole);
    let status = 0;
    try {
      const resp = await page.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" });
      status = resp?.status() ?? 0;
    } catch {
      status = -1;
    }
    await page.waitForTimeout(5000);
    const text = (await page.evaluate(() => document.body?.innerText ?? "")).trim();
    const finalUrl = page.url();
    const bounced = finalUrl.includes("/admin/login");
    const notFoundBody = /page not found|doesn'?t exist or has been moved/i.test(text);
    const empty = STATE_RE.empty.test(text);
    const err = STATE_RE.error.test(text);
    const paging = STATE_RE.paging.test(text) ? "yes" : "none";
    const actions = STATE_RE.actions.test(text) ? "yes" : "none";
    const audity = STATE_RE.audit.test(text) ? "yes" : "no";
    const adminOk = status === 200 && !bounced && !notFoundBody && text.length > 200 && pageErrors.length === 0;
    rows.push({
      path,
      status,
      finalUrl,
      bodyLength: text.length,
      adminOk,
      empty,
      err,
      paging,
      actions,
      audity,
      consoleErrors,
      pageErrors,
      bounced,
    });
    console.log(
      `${adminOk ? "OK  " : "FAIL"} ${path} — ${status}, ${text.length}c${empty ? ", empty" : ""}${
        err ? ", ERROR-STATE" : ""
      }${bounced ? ", BOUNCED" : ""}${pageErrors.length ? `, pageerror:${pageErrors[0].slice(0, 60)}` : ""}${
        consoleErrors.length ? `, console:${consoleErrors.length}` : ""
      }`,
    );
    page.off("pageerror", onPageError);
    page.off("console", onConsole);
  }
  return rows;
}

async function sweepDenied(browser, file, paths) {
  const context = await browser.newContext({ storageState: join("D:/qa-auth", file) });
  const page = await context.newPage();
  const out = {};
  for (const path of paths) {
    await page.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(4500);
    const text = (await page.evaluate(() => document.body?.innerText ?? "")).trim();
    const finalUrl = page.url();
    const emails = [...new Set(text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])];
    const money = (text.match(/\b(MYR|RM)\s?\d/gi) ?? []).length;
    const denied =
      /access denied|admin role required|not authoriz|permission denied|forbidden/i.test(text) ||
      !finalUrl.includes("/admin");
    const crashed = /something went wrong/i.test(text);
    out[path] = {
      denied,
      crashed,
      emails: emails.length,
      money,
      finalUrl,
      note: denied ? (finalUrl.includes("/admin") ? "denied-notice" : `redirect:${finalUrl}`) : crashed ? "CRASH" : "LEAK",
    };
    console.log(
      `  ${file} ${path} — ${denied ? "denied" : crashed ? "CRASH" : "LEAK"} (${out[path].note}), emails=${emails.length}, money=${money}`,
    );
  }
  await context.close();
  return out;
}

const browser = await chromium.launch(launchOptions);
const urls = routeList();
console.log(`admin routes: ${urls.length}\n`);

let adminRows = [];
let sm = {};
let player = {};

if (phase === "all" || phase === "admin") {
  const context = await browser.newContext({ storageState: join("D:/qa-auth", "admin.json") });
  const page = await context.newPage();
  adminRows = await sweepAdmin(page, urls);
  await context.close();
}

if (phase === "all" || phase === "denied") {
  console.log("\n== store_manager denied checks ==");
  sm = await sweepDenied(browser, "qa_store_mgr.json", DENIED_SAMPLE);
  console.log("\n== player denied checks ==");
  player = await sweepDenied(browser, "player_f.json", DENIED_SAMPLE);
}

await browser.close();

// ---- CSV ----
const header =
  "route,admin_ok,empty_state,error_state,paging,actions_audited,sm_denied,player_denied,console_errors,notes";
const lines = adminRows.map((r) => {
  const s = sm[r.path];
  const p = player[r.path];
  const notes = [
    r.bounced ? "bounced-to-login" : "",
    r.bodyLength <= 200 ? "thin-body" : "",
    r.pageErrors.length ? `pageerror:${r.pageErrors[0].slice(0, 60)}` : "",
    s ? `sm:${s.note}` : "",
    p ? `player:${p.note}` : "",
    r.audity === "yes" ? "mentions-audit" : "",
  ]
    .filter(Boolean)
    .join("; ");
  return [
    r.path,
    r.adminOk,
    r.empty,
    r.err,
    r.paging,
    r.actions,
    s ? s.denied && !s.crashed : "-",
    p ? p.denied && !p.crashed : "-",
    r.consoleErrors.length,
    JSON.stringify(notes),
  ].join(",");
});

const outDir = "specs/021-trust-admin-mcp-closure/evidence/phase-d";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "admin-routes.csv"), [header, ...lines].join("\n"));

mkdirSync("outputs/browser", { recursive: true });
writeFileSync(
  join("outputs/browser", "d4-admin-sweep.json"),
  JSON.stringify({ baseUrl, urls: urls.length, adminRows, sm, player }, null, 2),
);

const failed = adminRows.filter((r) => !r.adminOk);
console.log(`\nroutes=${adminRows.length} ok=${adminRows.length - failed.length} failed=${failed.length}`);
if (failed.length) console.log("failed:", failed.map((f) => f.path).join(", "));
console.log(`wrote ${outDir}/admin-routes.csv and outputs/browser/d4-admin-sweep.json`);
