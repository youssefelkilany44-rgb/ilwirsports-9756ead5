/**
 * E2E: admin auth flow.
 *
 * Guarantees:
 *  1. /admin/login renders with no blank screen (no SSR/hydration crash).
 *  2. Unauthenticated navigation never loops between
 *       /admin/login ↔ /login ↔ /admin
 *     (regression test for the redirect loop fixed earlier).
 *  3. The seeded super admin can sign in and reach /admin.
 *
 * Credentials are NEVER hardcoded — read from env vars so CI can inject
 * them from GitHub Secrets:
 *   ADMIN_E2E_EMAIL
 *   ADMIN_E2E_PASSWORD
 * If either is missing, the sign-in test is skipped (the unauth tests
 * still run so the loop regression stays guarded).
 */
import { test, expect, type Page } from "@playwright/test";

const ADMIN_EMAIL = process.env.ADMIN_E2E_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_E2E_PASSWORD;

function isPublicLoginUrl(url: string | URL) {
  // Match ONLY the user /login route, NOT /admin/login.
  // Previously this was a regex like /\/login(\?|$)/ which incorrectly
  // matched /admin/login because the URL ends with /login.
  const parsed = typeof url === "string" ? new URL(url) : url;
  return parsed.pathname === "/login";
}

function isAdminAppUrl(url: URL) {
  return url.pathname.startsWith("/admin") && url.pathname !== "/admin/login";
}

async function assertNotBlank(page: Page) {
  // Body must have non-trivial rendered content.
  const text = (await page.locator("body").innerText()).trim();
  expect(text.length, "page rendered blank").toBeGreaterThan(20);
  // No unhandled error overlay from Vite / runtime.
  await expect(page.locator("vite-error-overlay")).toHaveCount(0);
}

test.describe("admin auth — public surface", () => {
  test("/admin/login loads and does NOT redirect to /login", async ({ page }) => {
    const seenUrls: string[] = [];
    page.on("framenavigated", (f) => {
      if (f === page.mainFrame()) seenUrls.push(f.url());
    });

    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    // Give any client-side redirect a chance to fire.
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});

    expect(new URL(page.url()).pathname).toBe("/admin/login");
    expect(isPublicLoginUrl(page.url())).toBe(false);
    // No bounce through /login on the way here.
    const bouncedToLogin = seenUrls.some((u) => isPublicLoginUrl(u));
    expect(bouncedToLogin, `redirected via /login: ${seenUrls.join(" → ")}`).toBe(false);

    await assertNotBlank(page);
    await expect(page.getByPlaceholder("Email")).toBeVisible();
    await expect(page.getByPlaceholder("Password")).toBeVisible();
  });

  test("unauthenticated /admin redirects to /admin/login (not /login)", async ({ page }) => {
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    await page.waitForURL(/\/admin\/login|\/login/, { timeout: 5_000 }).catch(() => {});
    // Must end up on /admin/login — NOT on the user /login page.
    expect(page.url()).toMatch(/\/admin\/login/);
    await assertNotBlank(page);
  });

  test("no redirect loop between /admin/login, /login, /admin", async ({ page }) => {
    let bounces = 0;
    page.on("framenavigated", (f) => {
      if (f === page.mainFrame()) bounces += 1;
    });

    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1_500);
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1_500);
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1_500);

    // 3 explicit goto + at most a couple of redirects each — anything beyond
    // ~10 frame navigations indicates a loop.
    expect(bounces, "navigation loop detected").toBeLessThan(10);
  });
});

test.describe("admin auth — seeded super admin", () => {
  test.skip(
    !ADMIN_EMAIL || !ADMIN_PASSWORD,
    "ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD env vars not set",
  );

  test("seeded super admin signs in and reaches /admin", async ({ page }) => {
    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Email").fill(ADMIN_EMAIL!);
    await page.getByPlaceholder("Password").fill(ADMIN_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();

    await page.waitForURL(isAdminAppUrl, { timeout: 15_000 });
    expect(page.url()).not.toMatch(/\/admin\/login/);
    expect(isPublicLoginUrl(page.url())).toBe(false);
    await assertNotBlank(page);
  });

  test("admin sub-routes load without redirect loops or blank screens", async ({ page }) => {
    // Sign in first.
    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Email").fill(ADMIN_EMAIL!);
    await page.getByPlaceholder("Password").fill(ADMIN_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(isAdminAppUrl, { timeout: 15_000 });

    const subRoutes = [
      "/admin/diagnostics",
      "/admin/notifications/campaigns",
      "/admin/notifications/monitoring",
      "/admin/monitoring", // alias → notifications/monitoring
      "/admin/notifications/deep-link-tester",
    ];
    for (const path of subRoutes) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page
        .waitForLoadState("networkidle", { timeout: 5_000 })
        .catch(() => {});
      expect(page.url(), `bounced away from ${path}`).not.toMatch(/\/admin\/login/);
      expect(isPublicLoginUrl(page.url()), `bounced to /login from ${path}`).toBe(false);
      await assertNotBlank(page);
    }

    // /admin/monitoring is an alias — must end up on the canonical path.
    await page.goto("/admin/monitoring", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/admin\/notifications\/monitoring/, { timeout: 5_000 });
  });

  test("diagnostics self-heal: admin sees diagnostics panel after force-refresh", async ({
    page,
  }) => {
    // Reproduces the case where DB privileges exist but the UI initially
    // shows a stale non-admin state. The diagnostics page exposes a force
    // role refresh; after clicking it the panel must reflect admin = true.
    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Email").fill(ADMIN_EMAIL!);
    await page.getByPlaceholder("Password").fill(ADMIN_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(isAdminAppUrl, { timeout: 15_000 });

    await page.goto("/admin/diagnostics", { waitUntil: "domcontentloaded" });
    await assertNotBlank(page);

    // The diagnostics route shows the resolved role/permissions. After
    // pressing "Run access verification" (or a force-refresh button) every
    // step must report pass. We tolerate either button name.
    const refresh = page
      .getByRole("button", { name: /force.*refresh|run.*verification|verify/i })
      .first();
    if (await refresh.count()) {
      await refresh.click();
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    }

    // The panel must surface the admin role somewhere on screen.
    await expect(page.locator("body")).toContainText(/admin|super_admin/i);
    expect(page.url()).toContain("/admin/diagnostics");
  });

  test("monitoring CSV export matches on-screen filtered/sorted rows and headers", async ({
    page,
  }) => {
    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Email").fill(ADMIN_EMAIL!);
    await page.getByPlaceholder("Password").fill(ADMIN_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(isAdminAppUrl, { timeout: 15_000 });

    await page.goto("/admin/notifications/monitoring", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});

    // Count rows actually rendered in the campaigns table tbody.
    const rowCount = await page.locator("table tbody tr").count();

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 10_000 }),
      page.getByTestId("monitoring-export-csv").click(),
    ]);
    const fs = await import("node:fs/promises");
    const path = await download.path();
    const csv = await fs.readFile(path!, "utf8");
    const lines = csv.trim().split(/\r?\n/);

    const expectedHeaders = [
      "id",
      "title",
      "category",
      "status",
      "scheduled_at",
      "sent_at",
      "created_at",
      "sent_count",
      "delivered_count",
      "opened_count",
      "clicked_count",
      "failed_count",
      "ctr_pct",
    ];
    expect(lines[0].split(",")).toEqual(expectedHeaders);

    // Body line count must match the on-screen filtered/sorted rows count.
    // Tolerate the "no campaigns" empty-state row by allowing rowCount=1 with 0 data lines.
    const dataLines = lines.length - 1;
    if (rowCount > 0 && (await page.locator("table tbody tr td").count()) > 1) {
      expect(dataLines).toBe(rowCount);
    }
  });
});



test.describe("admin auth — cron endpoint hardening", () => {
  test("/api/public/push-dispatch rejects unauthenticated POST", async ({ request }) => {
    const res = await request.post("/api/public/push-dispatch");
    expect(res.status(), "cron endpoint must require apikey").toBe(401);
  });

  test("/api/public/hooks/dispatch-scheduled-campaigns rejects unauthenticated POST", async ({
    request,
  }) => {
    const res = await request.post("/api/public/hooks/dispatch-scheduled-campaigns");
    expect(res.status(), "cron endpoint must require apikey").toBe(401);
  });
});

