/**
 * 009 T035 — focused re-probe of the 7 NEEDS-RUNTIME class-B rows + login states.
 * Target: PRODUCTION (local dev lacks SUPABASE_SERVICE_ROLE_KEY, so its server
 * fns fail there — a local probe would measure the missing key, not the tabs).
 * Seeds a REAL admin session (token minted by scripts/qa-auth.mjs, in memory,
 * never printed) and follows the app's own SSR->login->forward chain.
 * Read-only navigation; no control is clicked. No PII recorded.
 *
 * Usage: node scripts/reprobe-class-b.cjs
 * Output: specs/009-admin-operating-surface/evidence/class-b-reprobe-2026-09-04.json
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const REPO = path.resolve(__dirname, "..");
const BASE = "https://ilwirsports.app";

function envValue(key) {
  const raw = fs.readFileSync(path.join(REPO, ".env"), "utf8");
  const m = raw.match(new RegExp(`${key}\\s*=\\s*"?([^"\\n]+)"?`));
  return m ? m[1].trim() : undefined;
}

async function main() {
  const URL = envValue("VITE_SUPABASE_URL");
  const ANON = envValue("VITE_SUPABASE_PUBLISHABLE_KEY");
  const ref = URL.split("//")[1].split(".")[0];
  const STORAGE_KEY = `sb-${ref}-auth-token`;

  const minted = JSON.parse(
    execFileSync("node", ["scripts/qa-auth.mjs", "--json"], { cwd: REPO, stdio: ["ignore", "pipe", "pipe"] }).toString(),
  );
  if (!minted.roles.includes("admin")) throw new Error("minted session is not admin");
  const now = Math.floor(Date.now() / 1000);
  const sessionValue = JSON.stringify({
    access_token: minted.access_token,
    refresh_token: "00000000-0000-4000-8000-000000000000",
    expires_in: 3600,
    expires_at: now + 3600,
    token_type: "bearer",
    user: { id: minted.user_id },
  });

  async function rest(p, token) {
    const r = await fetch(`${URL}/rest/v1/${p}`, {
      headers: { apikey: ANON, Authorization: `Bearer ${token}` },
    });
    if (!r.ok) return { error: r.status };
    return { rows: await r.json() };
  }
  const leagues = await rest("leagues?select=id&limit=1", minted.access_token);
  const leagueId = leagues.rows && leagues.rows[0] ? leagues.rows[0].id : null;
  const camps = await rest("push_campaigns?select=id&limit=1", minted.access_token);
  const campId = camps.rows && camps.rows[0] ? camps.rows[0].id : null;
  console.log(`fixtures: league=${leagueId || "NONE"} campaign=${campId || "NONE"}`);

  const { chromium } = require("@playwright/test");
  const browser = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, channel: "chrome" }));

  const results = [];
  async function probe(name, route, { authed = true } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    if (authed) {
      await ctx.addInitScript(([k, v]) => window.localStorage.setItem(k, v), [STORAGE_KEY, sessionValue]);
    }
    const page = await ctx.newPage();
    const consoleErrors = [];
    const failed = [];
    page.on("console", (m) => {
      if (m.type() === "error" && !/favicon|404/.test(m.text())) consoleErrors.push(m.text().slice(0, 200));
    });
    page.on("response", (r) => {
      if (r.status() >= 400 && !/favicon/.test(r.url())) failed.push(`${r.status()} ${r.url().slice(0, 140)}`);
    });
    let finalUrl = "";
    let h1 = "";
    let body = "";
    let error = null;
    try {
      await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded", timeout: 90000 });
      // Follow the app's SSR->login->forward chain (login effect forwards staff).
      await page.waitForTimeout(12000);
      finalUrl = page.url().replace(BASE, "");
      h1 = await page.locator("h1").first().textContent({ timeout: 8000 }).catch(() => "");
      body = (await page.locator("body").textContent({ timeout: 8000 }).catch(() => "")) || "";
    } catch (e) {
      error = `navigation: ${String(e.message).slice(0, 160)}`;
      try { finalUrl = page.url().replace(BASE, ""); } catch {}
    }
    results.push({
      name, route, authed, finalUrl,
      h1: (h1 || "").trim().slice(0, 80),
      adminUnavailable: /Admin unavailable/.test(body),
      hasTable: await page.locator("table").count().catch(() => 0).then((n) => n > 0).catch(() => false),
      inputs: await page.locator("input, select, button").count().catch(() => -1),
      bodyLen: (body || "").length,
      consoleErrors: consoleErrors.slice(0, 6),
      failed: failed.slice(0, 8),
      error,
    });
    await ctx.close();
  }

  await probe("diagnostics", "/admin/diagnostics");
  await probe("leagues-index", "/admin/leagues/");
  if (leagueId) await probe("leagues-detail", `/admin/leagues/${leagueId}`);
  else results.push({ name: "leagues-detail", note: "NO-FIXTURE: zero leagues rows" });
  if (campId) await probe("campaign-detail", `/admin/notifications/campaigns/${campId}`);
  else results.push({ name: "campaign-detail", note: "NO-FIXTURE: zero push_campaigns rows" });
  await probe("campaigns", "/admin/notifications/campaigns");
  await probe("monitoring", "/admin/notifications/monitoring");
  await probe("push-diagnostics", "/admin/push-diagnostics");
  await probe("login-signed-out", "/admin/login", { authed: false });
  await probe("login-signed-in", "/admin/login", { authed: true });

  await browser.close();
  const out = path.join(REPO, "specs", "009-admin-operating-surface", "evidence", "class-b-reprobe-2026-09-04.json");
  fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), base: BASE, results }, null, 2));
  for (const r of results) {
    console.log(
      `${r.name} | final=${r.finalUrl || r.note || "?"} | h1=${r.h1 || "-"} | adminUnavailable=${!!r.adminUnavailable} | table=${r.hasTable} | inputs=${r.inputs} | consoleErr=${(r.consoleErrors || []).length} | failed=${(r.failed || []).length}${r.error ? " | " + r.error : ""}`,
    );
    for (const f of r.failed || []) console.log(`    !! ${f}`);
    for (const c of r.consoleErrors || []) console.log(`    !! console: ${c}`);
  }
}

main().catch((e) => { console.error("REPROBE-FAILED:", e.message); process.exit(1); });
