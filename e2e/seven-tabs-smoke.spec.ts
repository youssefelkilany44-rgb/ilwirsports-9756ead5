import {
  test,
  expect,
  request,
  type Page,
  type Response,
  type ConsoleMessage,
} from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY;
const EMAIL = process.env.TEST_EMAIL ?? process.env.NON_STAFF_E2E_EMAIL;
const PASSWORD = process.env.TEST_PASSWORD ?? process.env.NON_STAFF_E2E_PASSWORD;
const ARTIFACT_DIR = process.env.SEVEN_TABS_ARTIFACT_DIR ?? "test-results/seven-tabs";

const FATAL_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /row-level security/i,
  /permission denied/i,
  /unauthorized: no authorization header/i,
  /\[object response\]/i,
  /hydration failed/i,
  /minified react error/i,
];

const TAB_STOPS = [
  { label: "Home", path: "/", heading: /ILWIR Sports|Home|Tonight|Near you/i },
  { label: "Sessions", path: "/sessions", heading: /Sessions/i },
  { label: "Chats", path: "/chats", heading: /Chats|Search/i },
  { label: "Clubs", path: "/clubs", heading: /The Clubs/i },
  { label: "Deen", path: "/deen", heading: /Today's prayers|Deen|Dhikr/i },
  { label: "Store", path: "/store", heading: /Store/i },
  { label: "Profile", path: "/profile", heading: /ILWIR Sports|Identity|Level/i },
] as const;

type TabLabel = (typeof TAB_STOPS)[number]["label"] | "SignIn";

interface BackendError {
  tab: TabLabel;
  status: number;
  method: string;
  url: string;
  isAnalytics: boolean;
  at: number;
}

function isAnalyticsUrl(url: string): boolean {
  return /analytics_events|\/analytics(\?|$)|\/_serverFn\/.*analytics/i.test(url);
}

function isBackendUrl(url: string): boolean {
  return (
    url.includes("/_serverFn/") ||
    url.includes("/rest/v1/") ||
    url.includes("/rpc/") ||
    url.includes("/auth/v1/")
  );
}

async function seedSession(page: Page) {
  const api = await request.newContext({
    baseURL: SUPABASE_URL,
    extraHTTPHeaders: { apikey: SUPABASE_KEY! },
  });
  const res = await api.post("/auth/v1/token?grant_type=password", {
    data: { email: EMAIL, password: PASSWORD },
  });
  expect(res.ok(), `sign-in failed: ${await res.text()}`).toBeTruthy();
  const session = await res.json();
  const projectRef = new URL(SUPABASE_URL!).hostname.split(".")[0];
  const storageKey = `sb-${projectRef}-auth-token`;
  await page.addInitScript(
    ({ storageKey, session }) => {
      localStorage.setItem(storageKey, JSON.stringify(session));
    },
    { storageKey, session },
  );
}

test.describe("authenticated seven-tab smoke", () => {
  test.skip(
    !SUPABASE_URL || !SUPABASE_KEY || !EMAIL || !PASSWORD,
    "Missing E2E auth/backend env vars",
  );

  test("clicks through all tabs without backend auth/RLS failures", async ({ page }, testInfo) => {
    let currentTab: TabLabel = "SignIn";
    const fatalErrors: string[] = [];
    const backendErrors: BackendError[] = [];

    page.on("console", (msg: ConsoleMessage) => {
      const text = msg.text();
      if (msg.type() === "error" && FATAL_PATTERNS.some((re) => re.test(text)))
        fatalErrors.push(text);
    });
    page.on("pageerror", (err) => {
      if (FATAL_PATTERNS.some((re) => re.test(err.message))) fatalErrors.push(err.message);
    });
    page.on("response", (res: Response) => {
      const url = res.url();
      if (!isBackendUrl(url)) return;
      const status = res.status();
      if (status < 400) return;
      backendErrors.push({
        tab: currentTab,
        status,
        method: res.request().method(),
        url,
        isAnalytics: isAnalyticsUrl(url),
        at: Date.now(),
      });
    });

    await seedSession(page);

    currentTab = "SignIn";
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#main-content")).toBeVisible({ timeout: 15_000 });

    const tabRenderMs: Record<string, number> = {};
    const analyticsBeforeTab: Record<string, number> = {};

    for (const tab of TAB_STOPS) {
      currentTab = tab.label;
      const tabStart = Date.now();
      analyticsBeforeTab[tab.label] = backendErrors.filter((e) => e.isAnalytics).length;
      const nav = page.locator("[data-bottom-nav]");
      await expect(nav).toBeVisible({ timeout: 15_000 });
      await nav.getByRole("link", { name: new RegExp(`^${tab.label}`) }).click();
      await page.waitForURL((url) => url.pathname === tab.path, { timeout: 15_000 });
      // Tab content must render within the budget even if analytics_events writes fail.
      await expect(page.locator("body"), `${tab.label} rendered`).toContainText(tab.heading, {
        timeout: 15_000,
      });
      const renderMs = Date.now() - tabStart;
      tabRenderMs[tab.label] = renderMs;
      expect(renderMs, `${tab.label} rendered within budget`).toBeLessThan(15_000);
      await page.waitForTimeout(250);
    }

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#main-content")).toBeVisible({ timeout: 15_000 });

    // Structured summary: counts by status + tab, plus per-tab render timings.
    const byTab: Record<string, BackendError[]> = {};
    const countsByStatus: Record<string, number> = {};
    const countsByTab: Record<string, number> = {};
    const analyticsCountsByTab: Record<string, number> = {};
    for (const e of backendErrors) {
      (byTab[e.tab] ??= []).push(e);
      countsByStatus[String(e.status)] = (countsByStatus[String(e.status)] ?? 0) + 1;
      countsByTab[e.tab] = (countsByTab[e.tab] ?? 0) + 1;
      if (e.isAnalytics) analyticsCountsByTab[e.tab] = (analyticsCountsByTab[e.tab] ?? 0) + 1;
    }
    const summary = {
      totals: {
        backend: backendErrors.length,
        analytics: backendErrors.filter((e) => e.isAnalytics).length,
        blocking: backendErrors.filter((e) => !e.isAnalytics).length,
        fatal: fatalErrors.length,
      },
      countsByStatus,
      countsByTab,
      analyticsCountsByTab,
      tabRenderMs,
    };
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    const logPath = join(ARTIFACT_DIR, "backend-errors.json");
    writeFileSync(logPath, JSON.stringify({ summary, byTab, fatalErrors }, null, 2));
    await testInfo.attach("backend-errors.json", {
      path: logPath,
      contentType: "application/json",
    });
    await testInfo.attach("backend-errors-summary.json", {
      body: JSON.stringify(summary, null, 2),
      contentType: "application/json",
    });

    // Dedicated assertion: analytics_events failures are counted and confirmed
    // non-blocking. We also enforce a strict per-tab navigation/render budget
    // (5s) that is tighter than the safety budget above — if analytics ever
    // started gating navigation, this would trip first.
    const NAV_BUDGET_MS = Number(process.env.SEVEN_TABS_NAV_BUDGET_MS ?? 5_000);
    const analyticsTotal = backendErrors.filter((e) => e.isAnalytics).length;
    console.log(`analytics_events failures (non-blocking, counted): ${analyticsTotal}`);
    for (const tab of TAB_STOPS) {
      const analyticsDuring = backendErrors.filter(
        (e) => e.isAnalytics && e.tab === tab.label,
      ).length;
      const ms = tabRenderMs[tab.label] ?? 0;
      expect(
        ms,
        `analytics_events must not delay ${tab.label} render/navigation beyond ${NAV_BUDGET_MS}ms (analytics failures on tab: ${analyticsDuring}, render ms: ${ms})`,
      ).toBeLessThan(NAV_BUDGET_MS);
    }

    const blocking = backendErrors.filter((e) => !e.isAnalytics);
    expect(fatalErrors, `fatal workflow errors:\n${fatalErrors.join("\n")}`).toEqual([]);
    expect(
      blocking,
      `backend 4xx/5xx during tab transitions:\n${blocking.map((e) => `[${e.tab}] ${e.status} ${e.method} ${e.url}`).join("\n")}`,
    ).toEqual([]);
  });
});
