import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Spec 009 S-W01/S-W02 store sweep — mirrors e2e/admin-w0-runtime-inventory.spec.ts
// (W0, 91 non-store routes) exactly, restricted to the 25 admin.store.* files.
// Deltas vs W0, all owner-mandated for this lane:
//   - Token is minted via `node scripts/qa-auth.mjs --json` (admin by default,
//     `--role member` for the non-admin control). The script reads the
//     owner-provisioned vault itself; this spec NEVER handles or types a
//     password. (Note: the script has no `--admin` flag — admin is its default
//     role. The lane brief's "no --admin" means the member control mint.)
//   - Target defaults to production https://ilwirsports.app (override with
//     PLAYWRIGHT_BASE_URL) so the bare gate command classifies production.
//     Navigation uses ABSOLUTE BASE-prefixed URLs throughout — never the
//     fixture-relative form — so the run cannot silently classify whatever
//     happens to listen on the config's localhost default.
//   - The /admin hold-check requires a document HTTP 200, not just a path
//     match: a 404 document keeps its path, so path-only checks pass
//     vacuously against a wrong origin.
//   - Reachability preflight fails LOUDLY as UNREACHABLE and stops — an
//     unreachable version.json is never reported as an auth failure.
//   - Writes specs/009-admin-operating-surface/inventory/store.md (25 rows)
//     plus specs/009-admin-operating-surface/evidence/store-sweep-notes.md.
//     The S-W06 merge (asserting 116 total) is NOT done here.

const root = process.cwd();
const out = join(root, "specs/009-admin-operating-surface/inventory");
const evidenceOut = join(root, "specs/009-admin-operating-surface/evidence");
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "https://ilwirsports.app";

type Class = "A" | "B" | "C" | "D";
type Row = { file: string; route: string; classification: Class | "UNCLASSIFIED"; rendered: string; controls: string; evidence: string; sha: string };

/** The published build this run measured — every row stamps the same number
 *  (spec header rule: SHA or UNKNOWN, never a guess). Set in the test body.
 *  UNREACHABLE aborts the run before any row is written, so no row can ever
 *  carry a guessed or UNKNOWN SHA. */
let measuredSha = "UNKNOWN";

async function measureSha(base: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(base.replace(/\/$/, "") + "/version.json", { signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new Error(`UNREACHABLE: ${(e as Error).message} — network/CDN outage, NOT an auth failure. Do not classify anything in this state.`);
  }
  if (!res.ok) throw new Error(`UNREACHABLE: target answered HTTP ${res.status} — network/CDN fault, NOT an auth failure. Do not classify anything in this state.`);
  const json = (await res.json()) as { build?: string };
  const sha = (json.build ?? "").slice(0, 9);
  if (!sha) throw new Error("UNREACHABLE: version.json answered but carried no build field — refusing to stamp rows with UNKNOWN.");
  return sha;
}

function discoveredRoutes() {
  return readdirSync(join(root, "src/routes"))
    .filter((file) => /^admin\.store(\..*)?\.tsx$/.test(file))
    .map((file) => {
      const source = readFileSync(join(root, "src/routes", file), "utf8");
      const match = source.match(/createFileRoute\("([^"\\]+)"\)/);
      if (!match) throw new Error(`No declared runtime route in ${file}`);
      return { file, route: match[1].replace(/\$[A-Za-z]+/g, "__a3_missing__") };
    })
    .sort((a, b) => a.file.localeCompare(b.file));
}

function safeText(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 140).replace(/[|`]/g, " ");
}

function mintToken(role: "admin" | "member"): { access_token: string; user_id: string; roles: string[] } {
  // Owner directive: NEVER handle or type a password. qa-auth.mjs reads the
  // owner-provisioned vault itself and prints only the token envelope.
  // The script takes no --admin flag; admin is its default role.
  const args = role === "admin" ? "--json" : "--json --role member";
  const raw = execSync(`node scripts/qa-auth.mjs ${args}`, { cwd: root, timeout: 60_000 }).toString();
  return JSON.parse(raw) as { access_token: string; user_id: string; roles: string[] };
}

function sessionSeed(minted: { access_token: string; user_id: string }) {
  // supabase-js storage key + session shape. expires_at is decoded from the
  // minted JWT's own exp claim (never guessed); projectRef from its iss.
  const payload = JSON.parse(Buffer.from(minted.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { iss?: string; exp?: number };
  if (!payload.iss) throw new Error("minted token carries no iss — refusing to guess the storage key");
  const storageKey = `sb-${new URL(payload.iss).hostname.split(".")[0]}-auth-token`;
  const session = {
    access_token: minted.access_token,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: payload.exp ?? Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "",
    user: { id: minted.user_id },
  };
  return { storageKey, session };
}

async function seedPage(page: Page, role: "admin" | "member") {
  const minted = mintToken(role);
  const { storageKey, session } = sessionSeed(minted);
  await page.addInitScript(
    ({ storageKey, session }) => {
      localStorage.setItem(storageKey, JSON.stringify(session));
    },
    { storageKey, session },
  );
  return { roles: minted.roles, userId: minted.user_id };
}

async function login(page: Page) {
  // Reachability is asserted FIRST (measureSha already threw UNREACHABLE if
  // the target was down) — a seeded session that will not hold fails here as
  // an auth/session fault, never as a per-route classification.
  await seedPage(page, "admin");
  // Cold-load hydration races production latency: retry the seeded landing a
  // bounded number of times before declaring failure (W0-measured: both raw
  // and app-shaped sessions hold on /admin with networkidle + settle).
  // Absolute URL (never fixture-relative) plus a document-200 requirement:
  // a 404 document keeps its path, so a path-only check would pass vacuously
  // against a wrong origin.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const resp = await page.goto(`${BASE}/admin`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(5_000);
    const finalPath = new URL(page.url()).pathname;
    if (resp?.status() === 200 && finalPath.startsWith("/admin") && finalPath !== "/admin/login") return;
    console.log(`seeded session bounce on attempt ${attempt} (doc=${resp?.status() ?? "none"} final=${finalPath}); reloading login surface to re-hydrate`);
    await page.goto(`${BASE}/admin/login`, { waitUntil: "networkidle", timeout: 45_000 });
    await page.waitForTimeout(3_000);
  }
  throw new Error(`seeded admin session did not hold after 3 attempts; final=${page.url()}`);
}

test.describe("Spec 009 S-W01/S-W02 store sweep", () => {
  test.setTimeout(30 * 60_000);

  test("opens every admin.store route and writes the store inventory", async ({ page, context }) => {
    measuredSha = await measureSha(BASE);
    console.log(`Store sweep measured production build SHA: ${measuredSha}`);
    const routes = discoveredRoutes();
    // 24 dotted admin.store.*.tsx files + the admin.store.tsx shell = 25.
    // 91 (W0) + 25 (here) = 116 total admin route files; the S-W06 merge
    // asserts that sum separately and is NOT done in this spec.
    expect(routes, "24 dotted store files plus the store shell").toHaveLength(25);
    await login(page);
    const rows: Row[] = [];

    for (const candidate of routes) {
      const errors: string[] = [];
      const failed: string[] = [];
      const onConsole = (m: { type(): string; text(): string }) => { if (m.type() === "error") errors.push(safeText(m.text())); };
      const onResponse = (r: { status(): number; url(): string }) => { if (r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); };
      page.on("console", onConsole);
      page.on("response", onResponse);
      let navigationError = "";
      try { await page.goto(`${BASE}${candidate.route}`, { waitUntil: "networkidle", timeout: 45_000 }); await page.waitForTimeout(2_000); }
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
      // W0-method demo gate: class D only with an owner-settled demo-data
      // answer for the file. No such answer exists for any store route, so no
      // store row can be forced D from this breadth pass; D stays available
      // for a future settled finding. C is likewise unassigned here (W0
      // assigned C only via its deep-link control, which belongs to the W0
      // route set, not the store set).
      const demo = false;
      const empty = /\b(no |nothing|empty|0 (?:results|rows|items|articles)|not yet)\b/i.test(state.body);
      const classification: Class = demo ? "D" : broken ? "B" : "A";
      const rendered = `${state.headings.join(" / ") || "no visible h1/h2"}; ${empty ? "empty-state signal" : "non-empty/no-empty signal"}; tables=${state.tables}; inputs=${state.inputs}`;
      rows.push({ file: candidate.file, route: candidate.route, classification, rendered, controls: state.buttons.join(" / ") || "none observed", evidence: `runtime open; final=${new URL(page.url()).pathname}; console=${errors.length}; failed=${failed.length}${navigationError ? "; navigation-timeout" : ""}`, sha: measuredSha });
    }

    // Non-admin control (mandated): ONE store route opened with a MEMBER
    // token in a fresh context. Records redirect-vs-empty so the sweep can
    // distinguish "empty" from "not permitted". No form is filled and no
    // mutation is sent — observe the final path and body signal only.
    const memberCtx = await context.browser()!.newContext();
    const memberPage = await memberCtx.newPage();
    await seedPage(memberPage, "member");
    const controlRoute = "/admin/store/products";
    let controlNavError = "";
    try { await memberPage.goto(`${BASE}${controlRoute}`, { waitUntil: "networkidle", timeout: 45_000 }); await memberPage.waitForTimeout(2_000); }
    catch (error) { controlNavError = safeText(String(error)); }
    const controlFinal = new URL(memberPage.url()).pathname;
    const controlBody = ((await memberPage.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").trim()).slice(0, 140);
    const controlEmpty = /\b(no |nothing|empty|0 (?:results|rows|items|articles)|not yet)\b/i.test(controlBody);
    const controlOutcome = `member token on ${controlRoute}: final=${controlFinal}${controlNavError ? `; nav=${controlNavError}` : ""}; body=${controlEmpty ? "empty-state signal" : "non-empty/no-empty signal"} (${controlBody || "no body text"})`;
    console.log(`NON-ADMIN CONTROL: ${controlOutcome}`);
    await memberCtx.close();

    mkdirSync(out, { recursive: true });
    mkdirSync(evidenceOut, { recursive: true });
    const counts = Object.fromEntries((["A", "B", "C", "D"] as Class[]).map((key) => [key, rows.filter((row) => row.classification === key).length]));
    const unclassified = rows.filter((row) => row.classification === "UNCLASSIFIED").length;

    const storeMd = [
      "# Spec 009 store runtime inventory (S-W01/S-W02)",
      "",
      "Domain: store",
      `SHA: ${measuredSha}`,
      "",
      `Rows: ${rows.length} (required: 25) — 24 admin.store.*.tsx files plus the admin.store.tsx shell, each exactly once.`,
      `Classes: A=${counts.A}; B=${counts.B}; C=${counts.C}; D=${counts.D}; UNCLASSIFIED=${unclassified}`,
      "Merge contract (S-W06, asserted separately by the orchestrator, NOT here): 91 (W0) + 25 (this file) = 116 total admin route files.",
      "",
      `Non-admin control: ${controlOutcome}`,
      "",
      "| Route file | Opened route | Class | What renders | Controls | Runtime evidence | SHA |",
      "|---|---|---|---|---|---|---|",
      ...rows.map((r) => `| ${r.file} | ${r.route} | ${r.classification} | ${r.rendered} | ${r.controls} | ${r.evidence} | ${r.sha} |`),
      "",
      "A means no B/C/D runtime failure signal in this breadth pass; it may be empty or populated. Dynamic detail routes were opened with a deliberately absent identifier and are never presented as a successful data-read claim.",
    ];
    writeFileSync(join(out, "store.md"), storeMd.join("\n"));

    const notesMd = [
      "# Store sweep run notes (S-W01/S-W02 evidence)",
      "",
      `Target: ${BASE}`,
      `Measured production build SHA: ${measuredSha} (frozen at run start from /version.json; stamped on every row)`,
      `Discovered store route files: ${routes.length} (required: 25)`,
      `Classes: A=${counts.A}; B=${counts.B}; C=${counts.C}; D=${counts.D}; UNCLASSIFIED=${unclassified}`,
      "",
      "## Method (mirrors W0 exactly unless noted)",
      "",
      "- Route discovery: src/routes files matching /^admin\\.store(\\..*)?\\.tsx$/, createFileRoute path per file, `$Param` segments opened as `__a3_missing__` (deliberately absent identifier — never a data-read claim).",
      "- Admin session: minted via `node scripts/qa-auth.mjs --json` (script reads the owner-provisioned vault; no password handled or typed), seeded via page.addInitScript BEFORE navigation under the supabase-js storage key derived from the token's own iss; expires_at from the token's own exp. Hold-checked on /admin with up to 3 attempts (W0 pattern).",
      "- Per-route signal: console errors + HTTP>=400 + navigation error + login redirect + body failure regex — identical to W0. Safe observation only: no publish/refund/payout/store-mutation action sent.",
      "- Demo gate: W0 assigns D only with an owner-settled demo-data answer per file; none exists for any store route, so no D is claimed from this pass. C is unassigned (W0's C came from its deep-link control, which belongs to the W0 route set).",
      "- Reachability preflight: version.json unreachable (or missing build) throws UNREACHABLE before any auth step — never recorded as an auth failure.",
      "",
      "## Non-admin control",
      "",
      `- ${controlOutcome}`,
      "- Member token minted via `node scripts/qa-auth.mjs --json --role member` (the script has no --admin flag; admin is its default, so the member mint must name --role member explicitly). Fresh browser context, addInitScript seeding before navigation, observe-only.",
      "- Purpose: distinguish an empty-but-permitted surface from a not-permitted redirect. A role-guard redirect lands on / (admin-only notice), NOT /admin/login — that split is the control's signal.",
      "",
      "## Not done here (left for the orchestrator / other lanes)",
      "",
      "- S-W06 merge and its 116-total assertion (91 W0 + 25 store). This spec writes store.md only and never touches inventory/README.md or any other inventory file.",
      "- No product-code change (nothing under src/ touched). No per-route write-path or purchase-flow proof — breadth classification only.",
      "",
      "## Voided runs (wrong-origin navigation, caught by cross-check — read before trusting any earlier store.md)",
      "",
      "- Two consecutive runs classified a 404 body (`Not Found / The requested URL was not found on the server...`, all 25 rows B) that did NOT come from production.",
      "- Cause: the spec navigated fixture-relative URLs, and the lane gate sets no PLAYWRIGHT_BASE_URL, so the fixture baseURL defaulted to http://localhost:8080 — where an unrelated local server (Werkzeug-style 404 page, verified by direct curl) answered every path with 404. The version.json SHA was still production's, which masked the origin mismatch.",
      "- Caught because an independent absolute-URL probe (same seeding, same build d2b1d7a46) returned document 200 + the real admin shell on /admin/store/products while the sweep reported 404 on the same path minutes apart.",
      "- Fix applied in-spec: all navigations are absolute BASE-prefixed URLs, and the /admin hold-check requires document HTTP 200 (a 404 document keeps its path, so the old path-only check passed vacuously). Only the run AFTER this fix counts; rows above are from that run.",
    ];
    writeFileSync(join(evidenceOut, "store-sweep-notes.md"), notesMd.join("\n"));

    expect(rows).toHaveLength(25);
    expect(unclassified, "zero UNCLASSIFIED rows or the run is void").toBe(0);
  });
});
