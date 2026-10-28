/**
 * Live admin walk — renders every admin URL on the deployed site and records
 * what a real browser sees: title, heading, body length, alert text, console
 * errors, page errors, failed requests, and 375px horizontal overflow.
 *
 * Credentials come from the environment and are never written to disk.
 * Output: docs/agentic/evidence/admin-walk-<date>/{results.json,shots/}
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.WALK_BASE ?? "https://ilwirsports.app";
const EMAIL = process.env.QA_ADMIN_EMAIL;
const PASSWORD = process.env.QA_ADMIN_PASSWORD;
const OUT = process.env.WALK_OUT ?? `docs/agentic/evidence/admin-walk-2026-10-29`;
const ONLY = process.env.WALK_ONLY ?? "";
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 375, height: 812 };

if (!EMAIL || !PASSWORD) {
  console.error("QA_ADMIN_EMAIL and QA_ADMIN_PASSWORD must be set");
  process.exit(2);
}

const NAV = [
  "/admin", "/admin/analytics", "/admin/funnel", "/admin/features",
  "/admin/store", "/admin/store/products", "/admin/store/collections", "/admin/store/homepage",
  "/admin/store/offers", "/admin/store/bundles", "/admin/store/boosts", "/admin/promo-codes",
  "/admin/store/wishlist", "/admin/orders", "/admin/shipping", "/admin/store/analytics",
  "/admin/store/health", "/admin/store/feed-diff", "/admin/store/audit", "/admin/store/versions",
  "/admin/store/settings", "/admin/payments", "/admin/payments-health", "/admin/payouts",
  "/admin/webhook-logs", "/admin/qr", "/admin/sandbox-checklist", "/admin/articles",
  "/admin/article-clusters", "/admin/entity-backfill", "/admin/seo-insights", "/admin/seo-findings",
  "/admin/seo-audit", "/admin/seo-scan", "/admin/seo-hub-qa", "/admin/seo-dispatch",
  "/admin/sessions", "/admin/competitions", "/admin/competitions/new", "/admin/competitions-queue",
  "/admin/leagues", "/admin/flex-disputes", "/admin/organizers", "/admin/clubs", "/admin/venues",
  "/admin/venue-signals", "/admin/venue-coverage", "/admin/venue-coverage-reports",
  "/admin/mosque-metrics", "/admin/reviews", "/admin/reports", "/admin/attendance-anomalies",
  "/admin/mvp", "/admin/announcements", "/admin/users", "/admin/signups", "/admin/roles",
  "/admin/memberships", "/admin/support", "/admin/reputation-verify", "/admin/invite-tokens",
  "/admin/invite-analytics", "/admin/notifications", "/admin/notifications/campaigns",
  "/admin/notifications/campaigns/status", "/admin/notifications/monitoring",
  "/admin/notifications/audit", "/admin/notifications/sw-failures",
  "/admin/notifications/deep-link-tester", "/admin/session-edit-emails", "/admin/installs",
  "/admin/sponsors", "/admin/perf", "/admin/errors", "/admin/connectors", "/admin/push-diagnostics",
  "/admin/diagnostics", "/admin/operations-coverage", "/admin/audit-log", "/admin/security-findings",
  "/admin/ai-calls", "/admin/store/mcp-control", "/admin/store/mcp-audit", "/admin/email-health",
  "/admin/email-domains", "/admin/auth-emails", "/admin/auth-email-diagnostics", "/admin/pwa",
  "/admin/branding", "/admin/splash", "/admin/play-page-audit", "/admin/import-verify",
  "/admin/import-audit", "/admin/permissions-test", "/admin/authorization-outcomes",
  "/admin/permission-denied-analytics", "/admin/onboarding-diagnostics",
  "/admin/personal-motivation-errors", "/admin/xp-audit", "/admin/dm-security", "/admin/debug",
];

// Store sub-nav tabs that the sidebar does not list.
const STORE_TABS = [
  "/admin/store/import", "/admin/store/audit-trail", "/admin/store/brain",
  "/admin/store/automation", "/admin/store/pdp-check", "/admin/store/jsonld-check",
];

// Reachable by URL only: five diagnostics outside the admin shell, plus the
// HitPay simulator linked from Delivery Monitoring.
const URL_ONLY = [
  "/admin/debug-clubs", "/admin/debug-serverfn", "/admin/rpc-errors", "/admin/sw-errors",
  "/admin/uk-seo", "/admin/notifications/hitpay-simulator", "/admin/prayer-tz-debug",
  "/admin/wishlist-alerts-preview", "/admin/audit", "/admin/store/preview",
  "/admin/store/preview/cart", "/admin/store/preview/checkout",
];

const ROUTES = [...new Set([...NAV, ...STORE_TABS, ...URL_ONLY])]
  .filter((u) => (ONLY ? u.includes(ONLY) : true))
  .sort();

const slug = (u) => u.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-").replace(/-$/, "") || "root";

fs.mkdirSync(path.join(OUT, "shots"), { recursive: true });

const IGNORE_NET = [
  /supabase\.co\/auth\/v1\/token\?grant_type=refresh_token/,
  /\/auth\/v1\/user$/,
  /google-analytics|googletagmanager|gtag\/js|clarity\.ms|sentry|hotjar|facebook\.net/,
  /favicon/,
];

function track(page) {
  const rec = { consoleErrors: [], pageErrors: [], netFailures: [] };
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text().slice(0, 400);
    if (IGNORE_NET.some((r) => r.test(t))) return;
    rec.consoleErrors.push(t);
  });
  page.on("pageerror", (e) => rec.pageErrors.push(String(e).slice(0, 400)));
  page.on("response", (r) => {
    const s = r.status();
    if (s < 400) return;
    const u = r.url();
    if (IGNORE_NET.some((rx) => rx.test(u))) return;
    rec.netFailures.push(`${s} ${u.replace(/^https?:\/\/[^/]+/, "").slice(0, 180)}`);
  });
  page.on("requestfailed", (r) => {
    const u = r.url();
    if (IGNORE_NET.some((rx) => rx.test(u))) return;
    rec.netFailures.push(`FAILED ${u.replace(/^https?:\/\/[^/]+/, "").slice(0, 180)}`);
  });
  return rec;
}

async function measure(page) {
  return page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const main = document.querySelector("main");
    const text = ((main ?? document.body).innerText ?? "").replace(/\s+/g, " ").trim();
    const alerts = [...document.querySelectorAll('[role="alert"]')]
      .filter(vis)
      .map((e) => (e.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 200))
      .filter(Boolean);
    const retry = [...document.querySelectorAll("button")].some((b) =>
      /^(retry|try again|reload)$/i.test((b.innerText ?? "").trim()),
    );
    const overflow = Math.max(
      document.documentElement.scrollWidth - window.innerWidth,
      document.body.scrollWidth - window.innerWidth,
    );
    const offenders = overflow > 2
      ? [...document.querySelectorAll("body *")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.right > window.innerWidth + 2 && r.width > 40 && vis(el);
          })
          .slice(0, 4)
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} +${Math.round(el.getBoundingClientRect().right - window.innerWidth)}px`)
      : [];
    return {
      title: document.title,
      h1: (document.querySelector("h1")?.innerText ?? "").replace(/\s+/g, " ").trim(),
      textLen: text.length,
      textHead: text.slice(0, 180),
      alerts,
      retry,
      overflow,
      offenders,
      shell: !!document.querySelector("aside nav"),
    };
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function settle(page, budget = 9000) {
  // 1. wait for the app to render something that is not the loading shell
  const readyStart = Date.now();
  while (Date.now() - readyStart < budget) {
    const ready = await page
      .evaluate(() => {
        const t = (document.querySelector("main")?.innerText ?? "").trim();
        return !!document.querySelector("h1") || t.length > 200;
      })
      .catch(() => true);
    if (ready) break;
    await sleep(250);
  }
  // 2. then wait for the network to go quiet
  const start = Date.now();
  let last = Date.now();
  let inflight = 0;
  const onReq = () => { inflight++; last = Date.now(); };
  const onDone = () => { inflight--; last = Date.now(); };
  page.on("request", onReq);
  page.on("requestfinished", onDone);
  page.on("requestfailed", onDone);
  try {
    while (Date.now() - start < 6000) {
      await sleep(200);
      if (inflight <= 0 && Date.now() - last > 700) break;
    }
  } finally {
    page.off("request", onReq);
    page.off("requestfinished", onDone);
    page.off("requestfailed", onDone);
  }
}

// The bundled headless shell may not match this Playwright build; prefer the
// real Chrome install, which is also closer to what the owner sees.
const CHANNEL = process.env.WALK_CHANNEL ?? "chrome";
const browser = await chromium.launch(CHANNEL === "bundled" ? {} : { channel: CHANNEL });
const context = await browser.newContext({ viewport: DESKTOP, deviceScaleFactor: 1 });
const page = await context.newPage();

// --- sign in through the real form ---
await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForSelector('input[type="password"]', { timeout: 30000 });
await sleep(1200); // let React attach its submit handler
await page.fill('input[type="email"], input[name="email"]', EMAIL);
await page.fill('input[type="password"]', PASSWORD);
await Promise.all([
  page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 60000 }),
  page.press('input[type="password"]', "Enter"),
]);
console.log("signed in ->", new URL(page.url()).pathname);

const results = [];
const t0 = Date.now();

for (const [i, route] of ROUTES.entries()) {
  const rec = track(page);
  const row = { route, index: i + 1 };
  try {
    const resp = await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 60000 });
    row.status = resp?.status() ?? null;
    await page.waitForSelector("main, [role='alert']", { timeout: 15000 }).catch(() => {});
    await settle(page);

    row.finalPath = new URL(page.url()).pathname;
    row.desktop = await measure(page);
    await page.screenshot({ path: path.join(OUT, "shots", `${String(i + 1).padStart(3, "0")}-${slug(route)}-1440.png`) });

    await page.setViewportSize(MOBILE);
    await sleep(600);
    row.mobile = await measure(page);
    await page.screenshot({ path: path.join(OUT, "shots", `${String(i + 1).padStart(3, "0")}-${slug(route)}-375.jpg`), type: "jpeg", quality: 55 });
    await page.setViewportSize(DESKTOP);
  } catch (e) {
    row.crash = String(e).slice(0, 300);
  }
  row.consoleErrors = rec.consoleErrors.slice(0, 8);
  row.pageErrors = rec.pageErrors.slice(0, 8);
  row.netFailures = [...new Set(rec.netFailures)].slice(0, 12);
  results.push(row);

  const flag = row.crash ? "CRASH" : row.desktop?.alerts?.length ? "ALERT" : "ok";
  console.log(`${String(i + 1).padStart(3, "0")}/${ROUTES.length} ${flag.padEnd(5)} ${route} -> ${row.finalPath ?? "?"} [${row.desktop?.textLen ?? 0}]${row.desktop?.overflow > 2 ? ` OF+${row.desktop.overflow}` : ""}${row.mobile?.overflow > 2 ? ` MOF+${row.mobile.overflow}` : ""}`);
}

fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ base: BASE, ranAt: new Date().toISOString(), routes: results }, null, 1));
console.log(`\n${results.length} routes in ${Math.round((Date.now() - t0) / 1000)}s -> ${OUT}`);
await browser.close();
