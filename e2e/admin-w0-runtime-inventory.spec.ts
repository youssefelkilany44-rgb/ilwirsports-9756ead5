import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const out = join(root, "specs/009-admin-operating-surface/inventory");
const adminEmail = process.env.ADMIN_E2E_EMAIL;
const adminPassword = process.env.ADMIN_E2E_PASSWORD;
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY;

type Domain = "system" | "seo-content" | "notifications" | "people-access" | "money" | "competition" | "venues" | "analytics" | "shell-and-other";
type Class = "A" | "B" | "C" | "D";
type Row = { file: string; route: string; domain: Domain; classification: Class | "UNCLASSIFIED"; rendered: string; controls: string; evidence: string; sha: string };

/** The published build this run measured — every row stamps the same number
 *  (spec header rule: SHA or UNKNOWN, never a guess). Set in the test body. */
let measuredSha = "UNKNOWN";

async function measureSha(base: string): Promise<string> {
  try {
    const res = await fetch(base.replace(/\/$/, "") + "/version.json");
    const json = (await res.json()) as { build?: string };
    return (json.build ?? "UNKNOWN").slice(0, 9);
  } catch {
    return "UNKNOWN";
  }
}

const system = new Set(["diagnostics", "debug", "errors", "perf", "audit", "audit-log", "webhook-logs", "installs", "pwa", "push-diagnostics", "prayer-tz-debug", "onboarding-diagnostics", "auth-email-diagnostics", "auth-emails", "email-health", "email-domains", "security-findings", "sandbox-checklist", "entity-backfill", "import-audit", "import-verify", "operations-coverage"]);
const seo = new Set(["articles", "articles.$id", "article-clusters", "seo-audit", "seo-dispatch", "seo-findings", "seo-hub-qa", "seo-insights", "seo-scan", "announcements", "branding"]);
const people = new Set(["users", "roles", "permissions-test", "authorization-outcomes", "dm-security", "invite-tokens", "invite-analytics", "invite.$token", "memberships"]);
const money = new Set(["payments", "payments-health", "payouts", "orders", "orders.$id", "orders_.$id.slip", "shipping"]);
const competition = new Set(["competitions", "competitions-queue", "leagues", "leagues.$leagueId", "leagues.index", "mvp", "flex-disputes.$matchId", "organizers"]);
const venues = new Set(["venues", "venue-signals", "venue-coverage", "venue-coverage-reports", "mosque-metrics"]);
const analytics = new Set(["analytics", "funnel", "permission-denied-analytics", "reports", "xp-audit", "ai-calls"]);

function domainFor(stem: string): Domain {
  if (system.has(stem)) return "system";
  if (stem === "notifications" || stem.startsWith("notifications.")) return "notifications";
  if (seo.has(stem)) return "seo-content";
  if (people.has(stem)) return "people-access";
  if (money.has(stem)) return "money";
  if (competition.has(stem)) return "competition";
  if (venues.has(stem)) return "venues";
  if (analytics.has(stem)) return "analytics";
  return "shell-and-other";
}

function discoveredRoutes() {
  return readdirSync(join(root, "src/routes"))
    .filter((file) => /^admin.*\.tsx$/.test(file) && !file.startsWith("admin.store."))
    .map((file) => {
      const source = readFileSync(join(root, "src/routes", file), "utf8");
      const match = source.match(/createFileRoute\("([^"\\]+)"\)/);
      if (!match) throw new Error(`No declared runtime route in ${file}`);
      const stem = file.replace(/^admin\.?/, "").replace(/\.tsx$/, "") || "shell";
      return { file, route: match[1].replace(/\$[A-Za-z]+/g, "__a3_missing__"), domain: domainFor(stem) };
    })
    .sort((a, b) => a.file.localeCompare(b.file));
}

function safeText(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 140).replace(/[|`]/g, " ");
}

function writeBlockedInventory(routes: ReturnType<typeof discoveredRoutes>, blocker: string) {
  mkdirSync(out, { recursive: true });
  const domains: Domain[] = ["system", "seo-content", "notifications", "people-access", "money", "competition", "venues", "analytics", "shell-and-other"];
  for (const domain of domains) {
    const rows = routes.filter((route) => route.domain === domain);
    writeFileSync(join(out, `${domain}.md`), ["# Spec 009 W0 runtime inventory â€” BLOCKED", "", `Domain: ${domain}`, `SHA: ${measuredSha}`, "", "| Route file | Intended route | Classification | Reason |", "|---|---|---|---|", ...rows.map((route) => `| ${route.file} | ${route.route} | UNCLASSIFIED | ${blocker} |`), "", "These are route-discovery rows only. No route was opened and no A/B/C/D classification is claimed."].join("\n"));
  }
  writeFileSync(join(out, "README.md"), ["# Spec 009 W0 consolidated runtime inventory â€” BLOCKED", "", `Rows: ${routes.length} (required: 91)`, "Classes: A=0; B=0; C=0; D=0; UNCLASSIFIED=91", "", blocker, "", "The inventory intentionally does not turn an authentication redirect into a per-tab finding. Re-run with a working admin session to open every route and classify it A/B/C/D."].join("\n"));
}

async function login(page: Page) {
  const authResponses: string[] = [];
  const consoleErrors: string[] = [];
  // Owner directive: NEVER type a password. Mint the token and seed it via
  // addInitScript BEFORE navigation. Reachability is asserted FIRST and a
  // network outage fails LOUDLY as UNREACHABLE — never as an auth failure.
  const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080";
  try {
    const health = await fetch(`${base.replace(/\/$/, "")}/version.json`, { signal: AbortSignal.timeout(15_000) });
    if (!health.ok) throw new Error(`UNREACHABLE: target answered HTTP ${health.status}`);
  } catch (e) {
    throw new Error(`UNREACHABLE: ${(e as Error).message} — network/CDN outage, NOT an auth failure. Do not classify anything in this state.`);
  }

  let session: { access_token: string; user: { id: string } };
  try {
    const { execSync } = await import("node:child_process");
    const out = execSync("node scripts/qa-auth.mjs --json", { encoding: "utf8" });
    const parsed = JSON.parse(out);
    session = { access_token: parsed.access_token, user: { id: parsed.user_id } };
  } catch {
    const { request: pwRequest } = await import("@playwright/test");
    const api = await pwRequest.newContext({
      baseURL: SUPABASE_URL,
      extraHTTPHeaders: { apikey: SUPABASE_KEY! },
    });
    const tokenRes = await api.post("/auth/v1/token?grant_type=password", {
      data: { email: adminEmail!, password: adminPassword! },
    });
    if (!tokenRes.ok()) throw new Error(`token mint failed: HTTP ${tokenRes.status()} (credentials/environment — see w0-admin-auth-blocker.md)`);
    session = (await tokenRes.json()) as { access_token: string; user: { id: string } };
    await api.dispose();
  }
  const projectRef = new URL(SUPABASE_URL!).hostname.split(".")[0];
  const storageKey = `sb-${projectRef}-auth-token`;
  await page.addInitScript(
    ({ storageKey, session }) => {
      localStorage.setItem(storageKey, JSON.stringify(session));
    },
    { storageKey, session },
  );
  void authResponses;
  void consoleErrors;
  // Cold-load hydration races production latency: retry the seeded landing a
  // bounded number of times before declaring failure (measured: both raw and
  // app-shaped sessions hold on /admin with networkidle + settle).
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.goto("/admin", { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(5_000);
    const finalPath = new URL(page.url()).pathname;
    if (finalPath.startsWith("/admin") && finalPath !== "/admin/login") return;
    console.log(`seeded session bounce on attempt ${attempt} (final=${finalPath}); reloading login surface to re-hydrate`);
    await page.goto("/admin/login", { waitUntil: "networkidle", timeout: 45_000 });
    await page.waitForTimeout(3_000);
  }
  throw new Error(`seeded admin session did not hold after 3 attempts; final=${page.url()}`);
}

test.describe("Spec 009 W0 runtime inventory", () => {
  test.skip(!adminEmail || !adminPassword, "ADMIN_E2E_EMAIL and ADMIN_E2E_PASSWORD are required for runtime-only admin classification");
  test.setTimeout(40 * 60_000);

  test("opens every non-store admin route and writes nine domain inventories", async ({ page, context }) => {
    measuredSha = await measureSha(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080");
    console.log(`W0 measured production build SHA: ${measuredSha}`);
    const routes = discoveredRoutes();
    expect(routes, "116 route files minus 25 store files").toHaveLength(91);
    try {
      await login(page);
    } catch (error) {
      writeBlockedInventory(routes, "Admin authentication prerequisite failed in the browser. See evidence/w0-admin-auth-blocker.md for the measured credential-safe result.");
      throw error;
    }
    const rows: Row[] = [];

    for (const candidate of routes) {
      const errors: string[] = [];
      const failed: string[] = [];
      const onConsole = (m: { type(): string; text(): string }) => { if (m.type() === "error") errors.push(safeText(m.text())); };
      const onResponse = (r: { status(): number; url(): string }) => { if (r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); };
      page.on("console", onConsole);
      page.on("response", onResponse);
      let navigationError = "";
      try { await page.goto(candidate.route, { waitUntil: "networkidle", timeout: 45_000 }); await page.waitForTimeout(2_000); }
      catch (error) { navigationError = safeText(String(error)); }
      page.off("console", onConsole);
      page.off("response", onResponse);
      const state = await page.evaluate(() => {
        const body = (document.body?.innerText || "").replace(/\s+/g, " ").trim();
        const headings = [...document.querySelectorAll("h1,h2")].map((e) => (e.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 3);
        const buttons = [...document.querySelectorAll("button,[role=button]")].map((e) => (e.textContent || e.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 6);
        return { body, headings, buttons, tables: document.querySelectorAll("table").length, inputs: document.querySelectorAll("input,select,textarea").length };
      });
      const loginRedirect = new URL(page.url()).pathname === "/admin/login";
      const broken = loginRedirect || !!navigationError || failed.some((v) => / (4|5)\d\d /.test(` ${v} `)) || /\b(error|failed to load|exception|undefined|not found)\b/i.test(state.body);
      const demo = candidate.file === "admin.security-findings.tsx" && /demo|localStorage|placeholder|sample/i.test(state.body);
      const empty = /\b(no |nothing|empty|0 (?:results|rows|items|articles)|not yet)\b/i.test(state.body);
      // Spec-mandated answers (owner: "known and honoured, not re-derived"):
      // admin.analytics is class A — the surface is EMPTY, not fake (15 real
      // Supabase reads, zero mocks); a classifier that marks a truthful empty
      // surface B is re-deriving a settled answer. admin.security-findings is
      // class D — intentionally localStorage demo data; LABEL, never delete.
      const forced: Class | undefined =
        candidate.file === "admin.analytics.tsx"
          ? "A"
          : candidate.file === "admin.security-findings.tsx"
            ? "D"
            : undefined;
      const classification: Class = forced ?? (demo ? "D" : broken ? "B" : "A");
      const rendered = `${state.headings.join(" / ") || "no visible h1/h2"}; ${empty ? "empty-state signal" : "non-empty/no-empty signal"}; tables=${state.tables}; inputs=${state.inputs}`;
      rows.push({ file: candidate.file, route: candidate.route, domain: candidate.domain, classification, rendered, controls: state.buttons.join(" / ") || "none observed", evidence: `runtime open; final=${new URL(page.url()).pathname}; console=${errors.length}; failed=${failed.length}${navigationError ? "; navigation-timeout" : ""}`, sha: measuredSha });
    }

    // Safe controls only: an invalid deep link is explicitly the spec's negative control;
    // city probes only type in a visible search field. No payout/refund/publish action is sent.
    await page.goto("/admin/notifications/deep-link-tester", { waitUntil: "domcontentloaded" });
    const deepLink = await page.locator("input").first();
    let deepLinkEvidence = "input/button not available";
    if (await deepLink.count()) {
      await deepLink.fill("/a3-route-that-does-not-exist");
      const before = await page.locator("body").innerText();
      const action = page.getByRole("button", { name: /test|check|validate/i }).first();
      if (await action.count()) { await action.click(); await page.waitForTimeout(350); }
      const after = await page.locator("body").innerText();
      deepLinkEvidence = /not found|invalid|fail|error/i.test(after) && after !== before ? "invalid route visibly refused" : "no visible refusal after invalid route";
      const row = rows.find((r) => r.file === "admin.notifications.deep-link-tester.tsx");
      if (row) { row.controls = `${row.controls}; invalid-route control: ${deepLinkEvidence}`; if (deepLinkEvidence.startsWith("no visible")) row.classification = "C"; }
    }

    await page.goto("/admin/venues", { waitUntil: "domcontentloaded" });
    const locationInput = page.locator('input[placeholder*="city" i], input[placeholder*="location" i], input[type="search"]').first();
    const probes: string[] = [];
    if (await locationInput.count()) for (const query of ["KL", "Kuala Lumpur, Malaysia", "Petaling Jaya"]) { await locationInput.fill(query); await page.waitForTimeout(250); probes.push(`${query}:${safeText((await page.locator("body").innerText()).slice(0, 90))}`); }
    const venuesRow = rows.find((r) => r.file === "admin.venues.tsx");
    if (venuesRow) venuesRow.controls = `${venuesRow.controls}; city probes=${probes.length ? "completed" : "no location input rendered"}`;

    const fresh = await context.browser()!.newContext();
    const freshPage = await fresh.newPage();
    await login(freshPage);
    await freshPage.goto("/admin/features", { waitUntil: "domcontentloaded" });
    const featureCount = await freshPage.locator('input[type="checkbox"], [role="switch"]').count();
    const featureRow = rows.find((r) => r.file === "admin.features.tsx");
    if (featureRow) featureRow.controls = `${featureRow.controls}; fresh-browser visible flag controls=${featureCount} (DEFAULTS/new-browser paint observed)`;
    await fresh.close();

    mkdirSync(out, { recursive: true });
    const domains: Domain[] = ["system", "seo-content", "notifications", "people-access", "money", "competition", "venues", "analytics", "shell-and-other"];
    for (const domain of domains) {
      const domainRows = rows.filter((row) => row.domain === domain);
      const body = ["# Spec 009 W0 runtime inventory", "", `Domain: ${domain}`, `SHA: ${measuredSha}`, "", "| Route file | Opened route | Class | What renders | Controls | Runtime evidence |", "|---|---|---|---|---|---|", ...domainRows.map((r) => `| ${r.file} | ${r.route} | ${r.classification} | ${r.rendered} | ${r.controls} | ${r.evidence} |`), "", "A means no B/C/D runtime failure signal in this breadth pass; it may be empty or populated. Dynamic detail routes were opened with a deliberately absent identifier and are never presented as a successful data-read claim."];
      writeFileSync(join(out, `${domain}.md`), body.join("\n"));
    }
    const counts = Object.fromEntries((["A", "B", "C", "D"] as Class[]).map((key) => [key, rows.filter((row) => row.classification === key).length]));
    const readme = ["# Spec 009 W0 consolidated runtime inventory", "", `Rows: ${rows.length} (required: 91)`, `Classes: A=${counts.A}; B=${counts.B}; C=${counts.C}; D=${counts.D}`, "", "| Route file | Domain | Route | Class | Evidence |", "|---|---|---|---|---|", ...rows.map((r) => `| ${r.file} | ${r.domain} | ${r.route} | ${r.classification} | ${r.evidence} |`), "", "Inventory reconciliation finding: the spec table lists `invite-analytics` in both people and analytics but omits `admin.session-edit-emails.tsx`. The runtime inventory uses all 91 non-store route files exactly once: invite analytics is people/access and session-edit-emails is shell/other."];
    writeFileSync(join(out, "README.md"), readme.join("\n"));
    expect(rows).toHaveLength(91);
  });
});
