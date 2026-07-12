/**
 * E2E: every settings category row, sub-row, and search result must
 * navigate to its target route without preload, hydration, or JS errors.
 *
 * Auth: requires TEST_EMAIL + TEST_PASSWORD env vars for a real Supabase
 * user in the preview project. If absent, the suite is skipped — the
 * /settings tree is auth-guarded and there is no anonymous fallback.
 *
 * Run:
 *   TEST_EMAIL=... TEST_PASSWORD=... \
 *   PLAYWRIGHT_BASE_URL=http://localhost:8080 \
 *   bunx playwright test e2e/settings-navigation.spec.ts
 */
import { test, expect, type Page, type ConsoleMessage } from "@playwright/test";

const EMAIL = process.env.TEST_EMAIL;
const PASSWORD = process.env.TEST_PASSWORD;

test.describe.configure({ mode: "serial" });

test.skip(!EMAIL || !PASSWORD, "TEST_EMAIL / TEST_PASSWORD not set");

/** Hard-failure patterns that indicate a real navigation/router bug. */
const FATAL_PATTERNS = [
  /_nonReactive/i,
  /Hydration failed/i,
  /Minified React error/i,
  /Failed to fetch dynamically imported module/i,
  /preloadRoute/i,
];

function attachConsoleGuard(page: Page): { errors: string[] } {
  const errors: string[] = [];
  const handler = (msg: ConsoleMessage) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (FATAL_PATTERNS.some((re) => re.test(text))) errors.push(text);
  };
  page.on("console", handler);
  page.on("pageerror", (err) => {
    if (FATAL_PATTERNS.some((re) => re.test(err.message))) errors.push(err.message);
  });
  return errors as never;
}

async function signIn(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel(/email/i).first().fill(EMAIL!);
  await page
    .getByLabel(/password/i)
    .first()
    .fill(PASSWORD!);
  await page
    .getByRole("button", { name: /sign in|log in/i })
    .first()
    .click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15_000 });
}

/** Top-level rows visible on /settings + their expected destination. */
const ROWS: Array<{ label: RegExp; to: string }> = [
  { label: /account/i, to: "/settings/account" },
  { label: /sports/i, to: "/settings/sports" },
  { label: /barakah/i, to: "/settings/barakah" },
  { label: /notifications/i, to: "/settings/notifications" },
  { label: /privacy/i, to: "/settings/privacy" },
  { label: /data/i, to: "/settings/data" },
  { label: /support/i, to: "/settings/support" },
];

/** Sub-rows under specific category pages we want to exercise. */
const SUB_ROWS: Array<{ from: string; to: string }> = [
  { from: "/settings/account", to: "/settings/account/change-password" },
  { from: "/settings/account", to: "/settings/account/sessions" },
  { from: "/settings/account", to: "/settings/account/connections" },
  { from: "/settings/privacy", to: "/settings/privacy/visibility" },
  { from: "/settings/privacy", to: "/settings/privacy/online" },
  { from: "/settings/privacy", to: "/settings/privacy/invites" },
  { from: "/settings/privacy", to: "/settings/privacy/blocked" },
  { from: "/settings/data", to: "/settings/data/export" },
  { from: "/settings/data", to: "/settings/data/delete" },
  { from: "/settings/support", to: "/settings/support/faq" },
];

test("every settings category row navigates to its target", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    if (FATAL_PATTERNS.some((re) => re.test(e.message))) errors.push(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && FATAL_PATTERNS.some((re) => re.test(m.text()))) {
      errors.push(m.text());
    }
  });

  await signIn(page);

  for (const row of ROWS) {
    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    const link = page.locator(`a[href="${row.to}"]`).first();
    await expect(link, `row ${row.to}`).toBeVisible();
    await link.click();
    await page.waitForURL((u) => u.pathname.startsWith(row.to), { timeout: 10_000 });
    expect(page.url()).toContain(row.to);
  }

  expect(errors, `fatal console/page errors:\n${errors.join("\n")}`).toEqual([]);
});

test("every settings sub-row navigates to its target", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    if (FATAL_PATTERNS.some((re) => re.test(e.message))) errors.push(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && FATAL_PATTERNS.some((re) => re.test(m.text()))) {
      errors.push(m.text());
    }
  });

  await signIn(page);

  for (const { from, to } of SUB_ROWS) {
    await page.goto(from, { waitUntil: "domcontentloaded" });
    const link = page.locator(`a[href="${to}"]`).first();
    await expect(link, `sub-row ${to} on ${from}`).toBeVisible();
    await link.click();
    await page.waitForURL((u) => u.pathname.startsWith(to), { timeout: 10_000 });
    expect(page.url()).toContain(to);
  }

  expect(errors, `fatal console/page errors:\n${errors.join("\n")}`).toEqual([]);
});

test("every search result navigates without preload/hydration errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    if (FATAL_PATTERNS.some((re) => re.test(e.message))) errors.push(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && FATAL_PATTERNS.some((re) => re.test(m.text()))) {
      errors.push(m.text());
    }
  });

  await signIn(page);

  // A handful of queries that should hit different SettingsSearch entries.
  const queries: Array<{ q: string; expect: string }> = [
    { q: "password", expect: "/settings/account/change-password" },
    { q: "sessions", expect: "/settings/account/sessions" },
    { q: "connected", expect: "/settings/account/connections" },
    { q: "visibility", expect: "/settings/privacy/visibility" },
    { q: "blocked", expect: "/settings/privacy/blocked" },
    { q: "export", expect: "/settings/data/export" },
    { q: "delete", expect: "/settings/data/delete" },
    { q: "ramadan", expect: "/settings/barakah" },
    { q: "support", expect: "/settings/support" },
  ];

  for (const { q, expect: target } of queries) {
    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    const search = page.getByPlaceholder(/search settings/i);
    await search.fill(q);
    const result = page.locator(`a[href="${target}"]`).first();
    await expect(result, `search "${q}" → ${target}`).toBeVisible();
    await result.click();
    await page.waitForURL((u) => u.pathname.startsWith(target), { timeout: 10_000 });
    expect(page.url()).toContain(target);
  }

  expect(errors, `fatal console/page errors:\n${errors.join("\n")}`).toEqual([]);
});
