/**
 * E2E: admin auth — hardening.
 *
 * Verifies unauthenticated users NEVER land on the user-facing /login
 * page from any /admin route, across three navigation modes:
 *   1. Hard refresh (full SSR pass).
 *   2. Initial SPA navigation (no prior session).
 *   3. Post-hydration client-side route transitions between /admin/* routes.
 *
 * Redirect tracing is enabled for this spec via:
 *   - VITE / process env DEBUG_AUTH_REDIRECTS=1 forwarded to the dev server
 *     (see playwright.config.ts)
 *   - localStorage.debugAuthRedirects=1 set via init script below
 * Every navigation should print a [redirect] line in either the page
 * console or the server stdout, making the chain visible in test logs.
 */
import { test, expect, type Page } from "@playwright/test";
import { attachRedirectLogOnFailure } from "./_helpers/auth-redirect-log";

test.afterEach(attachRedirectLogOnFailure);

const ADMIN_PATHS = [
  "/admin",
  "/admin/support",
  "/admin/diagnostics",
  "/admin/payments",
  "/admin/payments-health",
  "/admin/qr",
  "/admin/notifications",
];

async function instrumentNav(page: Page) {
  const seenUrls: string[] = [];
  const consoleLines: string[] = [];

  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) {
      const u = f.url();
      seenUrls.push(u);
      // Print the chain live so it shows up in `playwright test` output.
      // eslint-disable-next-line no-console
      console.log(`[nav] ${u}`);
    }
  });

  page.on("console", (msg) => {
    const t = msg.text();
    if (t.startsWith("[redirect]") || t.startsWith("[nav]")) {
      consoleLines.push(t);
      // eslint-disable-next-line no-console
      console.log(`[page-console] ${t}`);
    }
  });

  await page.addInitScript(() => {
    try {
      window.localStorage.setItem("debugAuthRedirects", "1");
      (window as any).__DEBUG_AUTH_REDIRECTS__ = true;
    } catch {
      /* noop */
    }
  });

  return { seenUrls, consoleLines };
}

function neverLanded(seenUrls: string[]) {
  return !seenUrls.some((u) => {
    const p = new URL(u).pathname;
    // Allow the admin login page; forbid the user-facing /login.
    return p === "/login" || p.startsWith("/login/");
  });
}

test.describe("admin auth — hardening (hard refresh + post-hydration)", () => {
  for (const path of ADMIN_PATHS) {
    test(`hard refresh of ${path} never lands on /login`, async ({ page }) => {
      const { seenUrls } = await instrumentNav(page);

      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
      // Settle any client-side redirect.
      await page
        .waitForURL(/\/admin\/login|\/admin\/?$/, { timeout: 5_000 })
        .catch(() => {});

      const final = new URL(page.url()).pathname;
      expect(
        neverLanded(seenUrls),
        `bounced through /login. chain=${seenUrls.join(" → ")}`,
      ).toBe(true);
      // Must end on /admin/login (for protected admin paths) or the path
      // itself (for /admin/login). Never on /login.
      expect(final).not.toMatch(/^\/login(\/|$)/);
      expect(final).toMatch(/^\/admin\/login$|^\/admin\/?$/);
    });
  }

  test("post-hydration client nav between admin routes never reaches /login", async ({
    page,
  }) => {
    const { seenUrls } = await instrumentNav(page);

    // Land on /admin/login (the only public admin surface).
    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    expect(new URL(page.url()).pathname).toBe("/admin/login");

    // Now drive client-side navigations to protected admin routes. Each
    // should bounce back to /admin/login — never to /login.
    for (const path of ["/admin", "/admin/support", "/admin/diagnostics"]) {
      await page.evaluate((p) => {
        window.history.pushState({}, "", p);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }, path);
      // Give the router a chance to run beforeLoad and redirect.
      await page.waitForURL(/\/admin\/login/, { timeout: 5_000 }).catch(() => {});
      const cur = new URL(page.url()).pathname;
      expect(cur, `client-nav to ${path} ended at ${cur}`).toBe("/admin/login");
      expect(cur).not.toMatch(/^\/login(\/|$)/);
    }

    expect(
      neverLanded(seenUrls),
      `client-nav bounced through /login. chain=${seenUrls.join(" → ")}`,
    ).toBe(true);
  });

  test("redirect chain trace for /admin, /admin/login, /admin/support", async ({
    page,
  }) => {
    for (const path of ["/admin", "/admin/login", "/admin/support"]) {
      const { seenUrls } = await instrumentNav(page);
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
      // eslint-disable-next-line no-console
      console.log(`[chain] ${path} -> ${seenUrls.map((u) => new URL(u).pathname).join(" → ")}`);
      expect(neverLanded(seenUrls)).toBe(true);
    }
  });
});
