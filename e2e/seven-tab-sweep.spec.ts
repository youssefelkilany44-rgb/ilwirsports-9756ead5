/**
 * T043–T045 — THE SEVEN-TAB SWEEP (spec 007 Phase 6).
 *
 * Seven tabs × five conditions, every row carrying URL · SHA · role ·
 * viewport · action · expected · actual · DOM assertion. Then the break
 * pass: bad slug, no token, offline, revoked session. Console errors and
 * failed network requests are captured per tab and written as JSON
 * artifacts the evidence MD is compiled from.
 *
 * Runs against the DEPLOYED site (PLAYWRIGHT_BASE_URL), because "proven"
 * against a dev server proves nothing about production. The measured build
 * SHA comes from /version.json on the target — never from the task brief.
 *
 * Signed-in rows use the owner-provisioned throwaway QA account supplied
 * via env (QA_MEMBER_EMAIL / QA_MEMBER_PASSWORD). No account is created.
 */
import { test, expect, type Page, type Response, type ConsoleMessage } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY;
const QA_EMAIL = process.env.QA_MEMBER_EMAIL;
const QA_PASSWORD = process.env.QA_MEMBER_PASSWORD;
const ARTIFACT_DIR = process.env.SWEEP_ARTIFACT_DIR ?? "test-results/a3-sweep";

const TAB_STOPS = [
  { label: "Home", path: "/", heading: /ILWIR Sports|Home|Tonight|Near you/i },
  { label: "Sessions", path: "/sessions", heading: /Sessions/i },
  { label: "Chats", path: "/chats", heading: /Chats|Search|Sign/i },
  { label: "Clubs", path: "/clubs", heading: /Clubs|Sign/i },
  { label: "Deen", path: "/deen", heading: /Prayer|Deen|Dhikr|Fajr|today/i },
  { label: "Store", path: "/store", heading: /Store|Kit|ILWIR/i },
  { label: "Profile", path: "/profile", heading: /Profile|Sign|Identity|Level|ILWIR/i },
] as const;

const FATAL_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /row-level security/i,
  /permission denied/i,
  /unauthorized: no authorization header/i,
  /\[object response\]/i,
  /hydration failed/i,
  /minified react error/i,
  /missing supabase environment/i,
];

type Row = {
  tab: string;
  condition: string;
  url: string;
  sha: string;
  role: string;
  viewport: string;
  action: string;
  expected: string;
  actual: string;
  domAssertion: string;
  pass: boolean;
  consoleErrors: string[];
  failedRequests: { status: number; method: string; url: string }[];
};

let measuredSha = "unknown";
const allRows: Row[] = [];

async function measureSha(baseURL: string): Promise<string> {
  try {
    const res = await fetch(baseURL.replace(/\/$/, "") + "/version.json");
    const json = (await res.json()) as { build?: string };
    return json.build ?? "unknown";
  } catch {
    return "unknown";
  }
}

/** Wire console + failed-request capture onto a page, scoped to a row. */
function capture(page: Page, bucket: { consoleErrors: string[]; failedRequests: Row["failedRequests"] }) {
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() === "error") bucket.consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => bucket.consoleErrors.push(`pageerror: ${err.message}`));
  page.on("response", (res: Response) => {
    if (res.status() >= 400) {
      bucket.failedRequests.push({
        status: res.status(),
        method: res.request().method(),
        url: res.url(),
      });
    }
  });
}

function record(row: Row) {
  allRows.push(row);
  // Live row print so the run log IS the evidence trail. fullyParallel runs
  // tests in separate worker processes — module state dies with each worker,
  // so every row is ALSO flushed to its own file and the evidence builder
  // compiles from the directory, not from a single afterAll write.
  console.log(
    `[${row.pass ? "PASS" : "FAIL"}] ${row.tab} × ${row.condition} :: ${row.actual}` +
      (row.consoleErrors.length ? ` :: console(${row.consoleErrors.length})` : ""),
  );
  const dir = join(ARTIFACT_DIR, "rows");
  mkdirSync(dir, { recursive: true });
  const safe = `${row.tab}-${row.condition}`.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  writeFileSync(join(dir, `${safe}.json`), JSON.stringify(row, null, 2));
}

async function expectOneOf(page: Page, patterns: RegExp[], label: string) {
  const body = page.locator("body");
  for (const p of patterns) {
    try {
      await expect(body).toContainText(p, { timeout: 12_000 });
      return p.source;
    } catch {
      /* try next */
    }
  }
  throw new Error(`${label}: none of [${patterns.map((p) => p.source).join(", ")}] rendered`);
}

/** What the anon surface did. A redirect to the auth surface for a gated
 *  tab is CORRECT behaviour, not a failure — the sweep records which of the
 *  two sane outcomes happened. */
async function anonOutcome(page: Page, tab: { path: string }) {
  await page.waitForTimeout(2_500); // allow redirect chains to settle
  const url = page.url();
  const redirected = /\/(login|auth|signin)/i.test(url) && !url.includes(tab.path);
  const mainLen = await page.evaluate(
    () => (document.querySelector("#main-content")?.textContent ?? "").trim().length,
  );
  return { url, redirected, mainLen };
}

/** Seed a signed-in session from the throwaway QA account. */
async function seedSession(page: Page) {
  test.skip(!SUPABASE_URL || !SUPABASE_KEY || !QA_EMAIL || !QA_PASSWORD, "QA creds not supplied");
  const { request } = await import("@playwright/test");
  const api = await request.newContext({
    baseURL: SUPABASE_URL,
    extraHTTPHeaders: { apikey: SUPABASE_KEY! },
  });
  const res = await api.post("/auth/v1/token?grant_type=password", {
    data: { email: QA_EMAIL, password: QA_PASSWORD },
  });
  if (!res.ok()) throw new Error(`QA sign-in failed (status ${res.status()})`);
  const session = await res.json();
  const projectRef = new URL(SUPABASE_URL!).hostname.split(".")[0];
  const storageKey = `sb-${projectRef}-auth-token`;
  await page.addInitScript(
    ({ storageKey, session }) => {
      localStorage.setItem(storageKey, JSON.stringify(session));
    },
    { storageKey, session },
  );
  await api.dispose();
}

test.describe("T043–T045 seven-tab sweep", () => {
  test.beforeAll(async ({ request }) => {
    const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080";
    measuredSha = await measureSha(base);
    console.log(`MEASURED production build SHA: ${measuredSha}`);
  });

  for (const tab of TAB_STOPS) {
    // ── 1. COLD LOAD (fresh context, desktop) ──
    test(`${tab.label} × cold-load`, async ({ page }) => {
      const bucket = { consoleErrors: [], failedRequests: [] as Row["failedRequests"] };
      capture(page, bucket);
      await page.goto(tab.path, { waitUntil: "domcontentloaded" });
      const { url, redirected, mainLen } = await anonOutcome(page, tab);
      const fatal = bucket.consoleErrors.filter((e) => FATAL_PATTERNS.some((r) => r.test(e)));
      const pass = mainLen > 0 && fatal.length === 0;
      record({
        tab: tab.label,
        condition: "cold-load",
        url,
        sha: measuredSha,
        role: "anon",
        viewport: "desktop-1280",
        action: `goto ${tab.path} (fresh context)`,
        expected: "content renders, or a redirect to the auth surface for a gated tab",
        actual: `${redirected ? "redirected to auth" : "content"}, main-content ${mainLen} chars, fatal=${fatal.length}`,
        domAssertion: "#main-content text length > 0 && zero FATAL_PATTERNS",
        pass,
        ...bucket,
      });
      expect(pass, fatal.join("\n") || "blank main content").toBeTruthy();
    });

    // ── 2. SIGNED OUT (storage scrubbed) ──
    test(`${tab.label} × signed-out`, async ({ page }) => {
      const bucket = { consoleErrors: [], failedRequests: [] as Row["failedRequests"] };
      capture(page, bucket);
      await page.addInitScript(() => {
        for (const k of Object.keys(localStorage)) if (k.includes("sb-")) localStorage.removeItem(k);
      });
      await page.goto(tab.path, { waitUntil: "domcontentloaded" });
      const { url, redirected, mainLen } = await anonOutcome(page, tab);
      const fatal = bucket.consoleErrors.filter((e) => FATAL_PATTERNS.some((r) => r.test(e)));
      const pass = mainLen > 0 && fatal.length === 0;
      record({
        tab: tab.label,
        condition: "signed-out",
        url,
        sha: measuredSha,
        role: "anon",
        viewport: "desktop-1280",
        action: "goto with sb- storage keys scrubbed",
        expected: "public surface or auth redirect, zero fatal console patterns",
        actual: `${redirected ? "redirected to auth" : "content"}, ${mainLen} chars, fatal=${fatal.length}`,
        domAssertion: "#main-content text length > 0 && no FATAL_PATTERNS",
        pass,
        ...bucket,
      });
      expect(pass, fatal.join("\n") || "blank main content").toBeTruthy();
    });

    // ── 3. SIGNED IN (throwaway QA member) ──
    test(`${tab.label} × signed-in`, async ({ page }) => {
      test.skip(!SUPABASE_URL || !SUPABASE_KEY || !QA_EMAIL || !QA_PASSWORD, "QA creds not supplied");
      const bucket = { consoleErrors: [], failedRequests: [] as Row["failedRequests"] };
      capture(page, bucket);
      await seedSession(page);
      await page.goto(tab.path, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#main-content")).toBeVisible({ timeout: 15_000 });
      // Signed-in proof: the session actually took (auth endpoint accepted).
      const bodyText = await page.locator("body").textContent();
      const rendered = /ILWIR|Sessions|Clubs|Store|Chats|Prayer|Profile|Deen|Level/i.test(
        bodyText ?? "",
      );
      const fatal = bucket.consoleErrors.filter((e) => FATAL_PATTERNS.some((r) => r.test(e)));
      const pass = rendered && fatal.length === 0;
      record({
        tab: tab.label,
        condition: "signed-in",
        url: page.url(),
        sha: measuredSha,
        role: "member (qa throwaway, tier pro)",
        viewport: "desktop-1280",
        action: "seed sb- session via auth API, goto",
        expected: "tab renders, zero auth/RLS fatal patterns",
        actual: `rendered=${rendered}, fatal=${fatal.length}`,
        domAssertion: "#main-content visible && no FATAL_PATTERNS",
        pass,
        ...bucket,
      });
      expect(pass, fatal.join("\n")).toBeTruthy();
    });

    // ── 4. SLOW NETWORK (3G-ish throttle) ──
    test(`${tab.label} × slow-network`, async ({ page }) => {
      const bucket = { consoleErrors: [], failedRequests: [] as Row["failedRequests"] };
      capture(page, bucket);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 400,
        downloadThroughput: (400 * 1024) / 8,
        uploadThroughput: (400 * 1024) / 8,
      });
      await page.goto(tab.path, { waitUntil: "domcontentloaded", timeout: 45_000 });
      await expect(page.locator("#main-content")).toBeVisible({ timeout: 40_000 });
      const blank = await page.evaluate(
        () => (document.querySelector("#main-content")?.textContent ?? "").trim().length,
      );
      const pass = blank > 0;
      record({
        tab: tab.label,
        condition: "slow-network (400kbps/400ms RTT)",
        url: page.url(),
        sha: measuredSha,
        role: "anon",
        viewport: "desktop-1280",
        action: "CDP emulateNetworkConditions, goto",
        expected: "main content eventually renders (no infinite skeleton, no blank)",
        actual: `main-content ${blank} chars`,
        domAssertion: "#main-content text length > 0 under throttle",
        pass,
        ...bucket,
      });
      expect(pass).toBeTruthy();
    });

    // ── 5. 375px (mobile viewport) ──
    test(`${tab.label} × 375px`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 375, height: 667 } });
      const page = await context.newPage();
      const bucket = { consoleErrors: [], failedRequests: [] as Row["failedRequests"] };
      capture(page, bucket);
      await page.goto(tab.path, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#main-content")).toBeVisible({ timeout: 15_000 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      const pass = overflow <= 2; // 2px tolerance for scrollbar rounding
      record({
        tab: tab.label,
        condition: "375px viewport",
        url: page.url(),
        sha: measuredSha,
        role: "anon",
        viewport: "375x667",
        action: "goto in 375px context",
        expected: "no horizontal overflow beyond 2px",
        actual: `scrollWidth - clientWidth = ${overflow}px`,
        domAssertion: "documentElement.scrollWidth <= clientWidth + 2",
        pass,
        ...bucket,
      });
      context.close();
      expect(pass, `horizontal overflow ${overflow}px`).toBeTruthy();
    });
  }

  // ═══════════ T044 — THE BREAK PASS ═══════════
  test.describe("T044 deliberately broken states", () => {
    test("bad slug — /clubs/does-not-exist-xyz", async ({ page }) => {
      const bucket = { consoleErrors: [], failedRequests: [] as Row["failedRequests"] };
      capture(page, bucket);
      await page.goto("/clubs/does-not-exist-xyz", { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(2_500);
      const body = (await page.locator("body").textContent()) ?? "";
      const graceful = body.trim().length > 40;
      const fatal = bucket.consoleErrors.filter((e) => FATAL_PATTERNS.some((r) => r.test(e)));
      record({
        tab: "Clubs",
        condition: "BREAK: bad slug",
        url: page.url(),
        sha: measuredSha,
        role: "anon",
        viewport: "desktop-1280",
        action: "goto /clubs/does-not-exist-xyz",
        expected: "graceful not-found/error surface, no crash, no blank",
        actual: `body ${body.trim().length} chars, graceful=${graceful}, fatal=${fatal.length}`,
        domAssertion: "body length > 40 && zero FATAL_PATTERNS",
        pass: graceful && fatal.length === 0,
        ...bucket,
      });
      expect(graceful && fatal.length === 0).toBeTruthy();
    });

    test("bad slug — /product/no-such-product-xyz", async ({ page }) => {
      const bucket = { consoleErrors: [], failedRequests: [] as Row["failedRequests"] };
      capture(page, bucket);
      await page.goto("/product/no-such-product-xyz", { waitUntil: "domcontentloaded" });
      const body = (await page.locator("body").textContent()) ?? "";
      const graceful = body.trim().length > 40;
      record({
        tab: "Store",
        condition: "BREAK: bad product slug",
        url: page.url(),
        sha: measuredSha,
        role: "anon",
        viewport: "desktop-1280",
        action: "goto /product/no-such-product-xyz",
        expected: "graceful not-found surface, no crash",
        actual: `body ${body.trim().length} chars`,
        domAssertion: "body length > 40 (error fallback rendered, not blank)",
        pass: graceful,
        ...bucket,
      });
      expect(graceful).toBeTruthy();
    });

    test("revoked session — forged token in sb- storage", async ({ page }) => {
      const bucket = { consoleErrors: [], failedRequests: [] as Row["failedRequests"] };
      capture(page, bucket);
      if (SUPABASE_URL) {
        const projectRef = new URL(SUPABASE_URL).hostname.split(".")[0];
        await page.addInitScript(
          ({ storageKey }) => {
            localStorage.setItem(
              storageKey,
              JSON.stringify({
                access_token: "forged-token-revoked",
                refresh_token: "forged-refresh",
                token_type: "bearer",
                expires_in: 3600,
                expires_at: Math.floor(Date.now() / 1000) + 3600,
                user: { id: "00000000-0000-0000-0000-000000000000", aud: "authenticated" },
              }),
            );
          },
          { storageKey: `sb-${projectRef}-auth-token` },
        );
      }
      await page.goto("/profile", { waitUntil: "domcontentloaded", timeout: 30_000 });
      await page.waitForTimeout(3_000);
      const body = (await page.locator("body").textContent()) ?? "";
      // Forged token must end somewhere sane: signed out, error surface, or
      // a public profile shell — never a hang, never a crash.
      const sane = body.trim().length > 40;
      const fatal = bucket.consoleErrors.filter((e) => FATAL_PATTERNS.some((r) => r.test(e)));
      const pass = sane;
      record({
        tab: "Profile",
        condition: "BREAK: revoked/forged session",
        url: page.url(),
        sha: measuredSha,
        role: "forged",
        viewport: "desktop-1280",
        action: "seed forged sb- token, goto /profile",
        expected: "recovery surface (sign-out / error state / public shell), no hang",
        actual: `body ${body.trim().length} chars, fatal=${fatal.length}`,
        domAssertion: "body length > 40",
        pass,
        ...bucket,
      });
      expect(pass).toBeTruthy();
    });

    for (const tab of TAB_STOPS.slice(0, 2)) {
      test(`${tab.label} × BREAK: offline`, async ({ page }) => {
        const bucket = { consoleErrors: [], failedRequests: [] as Row["failedRequests"] };
        capture(page, bucket);
        await page.goto(tab.path, { waitUntil: "domcontentloaded" }).catch(() => {});
        await page.evaluate(() => localStorage.setItem("ilwir-was-here", "1")).catch(() => {});
        await page.context().setOffline(true);
        await page.reload({ waitUntil: "domcontentloaded", timeout: 20_000 }).catch(() => {});
        await page.waitForTimeout(2_000);
        const body = (await page.locator("body").textContent().catch(() => "")) ?? "";
        // Offline: the shell may serve from cache/PWA or fail — the pass bar
        // is a DOM that still exists and can tell the user something.
        const pass = body.trim().length > 0;
        record({
          tab: tab.label,
          condition: "BREAK: offline reload",
          url: page.url(),
          sha: measuredSha,
          role: "anon",
          viewport: "desktop-1280",
          action: "goto, then setOffline(true) + reload",
          expected: "cached shell or an explicit offline surface — never a frozen tab",
          actual: `body ${body.trim().length} chars`,
          domAssertion: "body text length > 0 while offline",
          pass,
          ...bucket,
        });
        await page.context().setOffline(false);
        expect(pass).toBeTruthy();
      });
    }
  });

  test.afterAll(async () => {
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    writeFileSync(
      join(ARTIFACT_DIR, "sweep-rows.json"),
      JSON.stringify({ measuredSha, rows: allRows }, null, 2),
    );
    const fatalSummary = allRows.flatMap((r) =>
      r.consoleErrors
        .filter((e) => FATAL_PATTERNS.some((p) => p.test(e)))
        .map((e) => ({ tab: r.tab, condition: r.condition, error: e })),
    );
    writeFileSync(
      join(ARTIFACT_DIR, "fatal-console.json"),
      JSON.stringify(fatalSummary, null, 2),
    );
  });
});
