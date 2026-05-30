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

    expect(page.url()).toContain("/admin/login");
    expect(page.url()).not.toMatch(/\/login(\?|$)/);
    // No bounce through /login on the way here.
    const bouncedToLogin = seenUrls.some((u) => /\/login(\?|$)/.test(new URL(u).pathname + new URL(u).search));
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

    await page.waitForURL(/\/admin(\/|$)/, { timeout: 15_000 });
    expect(page.url()).not.toMatch(/\/admin\/login/);
    expect(page.url()).not.toMatch(/\/login(\?|$)/);
    await assertNotBlank(page);
  });
});
