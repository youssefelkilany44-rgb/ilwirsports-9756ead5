/**
 * Phase D, D3 — sweep every admin.store.* route (plus the order surfaces) as the
 * admin persona in a real browser. Records for each route: final URL, HTTP
 * status, rendered body size, page errors, console errors, and whether the page
 * shows its not-found/empty/loading state instead of content.
 *
 * This is the browser half of the D3 route checks; the data-level halves
 * (feed diff, audit events, errors, sales report, PDP check) are proven through
 * the MCP tools in the same lane.
 *
 * Usage:
 *   node scripts/qa/d3-store-routes.mjs [baseUrl]
 *
 * Writes outputs/browser/d3-store-routes-<label>.json and .csv. Exits 1 on any
 * route that fails to render (non-200, blank body, or page error).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const label = process.argv[3] ?? "live";

const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const QA_ORDER_ID = "a099bd6d-978c-446a-8221-f14ec275f8a1";
const QA_PRODUCT_SLUG = "ilwir-obsidian-energy";
const QA_PRODUCT_ID = "fcab8016-5601-4470-92fe-851983087dfb";

/** Every admin.store.* surface in the deployed route tree, in nav order. */
const ROUTES = [
  "/admin/store",
  "/admin/store/products",
  "/admin/store/collections",
  "/admin/store/homepage",
  "/admin/store/bundles",
  "/admin/store/offers",
  "/admin/store/boosts",
  "/admin/store/automation",
  "/admin/store/analytics",
  "/admin/store/feed-diff",
  "/admin/store/jsonld-check",
  "/admin/store/pdp-check",
  "/admin/store/health",
  "/admin/store/versions",
  "/admin/store/import",
  "/admin/store/audit",
  "/admin/store/audit-trail",
  `/admin/store/audit-events/${QA_PRODUCT_ID}`,
  "/admin/store/mcp-audit",
  "/admin/store/mcp-control",
  "/admin/store/wishlist",
  "/admin/store/settings",
  "/admin/store/brain",
  "/admin/store/preview",
  `/admin/store/preview/product/${QA_PRODUCT_SLUG}`,
  "/admin/store/preview/cart",
  "/admin/store/preview/checkout",
  `/admin/store/preview/order/${QA_ORDER_ID}`,
  "/admin/orders",
  `/admin/orders/${QA_ORDER_ID}`,
  `/admin/orders/${QA_ORDER_ID}/slip`,
];

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ storageState: join("D:/qa-auth", "admin.json") });
const page = await context.newPage();

const rows = [];
let failures = 0;

for (const path of ROUTES) {
  const pageErrors = [];
  const consoleErrors = [];
  const onPageError = (e) => pageErrors.push(String(e?.message ?? e));
  const onConsole = (m) => {
    if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160));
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
  await page.waitForTimeout(6000);
  const finalUrl = page.url();
  const bodyText = (await page.evaluate(() => document.body?.innerText ?? "")).trim();
  const title = await page.title();
  const notFound = /page not found|doesn'?t exist or has been moved/i.test(bodyText);
  const emptyState = /no (products|orders|items|results|data)|nothing (here|yet)|empty/i.test(bodyText);
  const stillLoading = /loading\.\.\.|loading…/i.test(bodyText) && bodyText.length < 120;

  const row = {
    path,
    status,
    finalUrl,
    title,
    bodyLength: bodyText.length,
    notFound,
    emptyState,
    stillLoading,
    pageErrors,
    consoleErrors: consoleErrors.slice(0, 5),
  };
  rows.push(row);
  const ok =
    status === 200 && !row.notFound && !row.stillLoading && bodyText.length > 200 && pageErrors.length === 0;
  console.log(
    `${ok ? "PASS" : "FAIL"} · ${path} — ${status}, ${bodyText.length} chars${
      row.notFound ? ", 404-body" : ""
    }${row.emptyState ? ", empty-state" : ""}${row.stillLoading ? ", still-loading" : ""}${
      pageErrors.length ? `, pageerror: ${pageErrors[0].slice(0, 80)}` : ""
    }`,
  );
  if (!ok) failures++;

  page.off("pageerror", onPageError);
  page.off("console", onConsole);
}

await browser.close();

const out = { baseUrl, startedAt: new Date().toISOString(), routes: rows, failures };
mkdirSync("outputs/browser", { recursive: true });
writeFileSync(join("outputs/browser", `d3-store-routes-${label}.json`), JSON.stringify(out, null, 2));
const csv = ["route,status,final_url,title,body_length,not_found,empty_state,still_loading,page_errors"]
  .concat(
    rows.map((r) =>
      [
        r.path,
        r.status,
        r.finalUrl,
        JSON.stringify(r.title),
        r.bodyLength,
        r.notFound,
        r.emptyState,
        r.stillLoading,
        JSON.stringify(r.pageErrors.join(" | ")),
      ].join(","),
    ),
  )
  .join("\n");
writeFileSync(join("outputs/browser", `d3-store-routes-${label}.csv`), csv);
console.log(
  `\n${failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`} — wrote outputs/browser/d3-store-routes-${label}.{json,csv}`,
);
process.exit(failures === 0 ? 0 : 1);
