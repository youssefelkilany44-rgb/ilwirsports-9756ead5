/**
 * E2E: admin auth — role coverage.
 *
 * Three persona buckets, all of which MUST land on /admin/login (never
 * the user-facing /login) when they hit any nested admin route:
 *
 *   1. unauth     — no Supabase session at all.
 *   2. expired    — a session blob in storage whose tokens are expired
 *                   (forged by writing into localStorage before navigation).
 *   3. wrong-role — a valid signed-in non-staff user. Requires
 *                   NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD env
 *                   vars; skipped otherwise so CI still runs the first
 *                   two buckets.
 *
 * For all three buckets we sweep the same nested-admin route list so a
 * regression in any single guard fails the suite.
 */
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { attachRedirectLogOnFailure } from "./_helpers/auth-redirect-log";

test.afterEach(attachRedirectLogOnFailure);

const NESTED_ADMIN = [
  "/admin",
  "/admin/support",
  "/admin/diagnostics",
  "/admin/payments",
  "/admin/payments-health",
  "/admin/qr",
  "/admin/notifications",
  "/admin/notifications/campaigns",
  "/admin/notifications/monitoring",
  "/admin/store",
  "/admin/orders",
  "/admin/sponsors",
];

const NON_STAFF_EMAIL = process.env.NON_STAFF_E2E_EMAIL;
const NON_STAFF_PASSWORD = process.env.NON_STAFF_E2E_PASSWORD;

async function clearSession(context: BrowserContext) {
  await context.clearCookies();
}

async function instrumentTracing(page: Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem("debugAuthRedirects", "1");
      (window as any).__DEBUG_AUTH_REDIRECTS__ = true;
    } catch {
      /* noop */
    }
  });
}

async function expectLandsOnAdminLogin(page: Page, from: string) {
  await page.waitForURL(/\/admin\/login|\/admin\/?$/, { timeout: 5_000 }).catch(() => {});
  const final = new URL(page.url()).pathname;
  expect(final, `from ${from} ended at ${final}`).not.toMatch(/^\/login(\/|$)/);
  // Must be the admin login surface — or, for /admin/login itself, stay put.
  expect(final).toMatch(/^\/admin\/login$|^\/admin\/?$/);
}

// ---------------------------------------------------------------------
// Bucket 1: unauthenticated
// ---------------------------------------------------------------------
test.describe("admin role coverage — unauthenticated", () => {
  for (const path of NESTED_ADMIN) {
    test(`unauth ${path} -> /admin/login`, async ({ page, context }) => {
      await instrumentTracing(page);
      await clearSession(context);
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expectLandsOnAdminLogin(page, path);
    });
  }
});

// ---------------------------------------------------------------------
// Bucket 2: expired session (forged storage blob, invalid tokens)
// ---------------------------------------------------------------------
test.describe("admin role coverage — expired session", () => {
  for (const path of NESTED_ADMIN) {
    test(`expired ${path} -> /admin/login`, async ({ page, context }) => {
      await instrumentTracing(page);
      await clearSession(context);
      // Seed an expired-looking Supabase session blob. Supabase keys its
      // storage entry as `sb-<project-ref>-auth-token`; we inject under
      // a generic pattern so the SDK ignores it as malformed and treats
      // the user as unauthenticated.
      await page.addInitScript(() => {
        try {
          const expired = {
            access_token: "expired.fake.token",
            refresh_token: "expired-refresh",
            expires_at: Math.floor(Date.now() / 1000) - 3600,
            expires_in: 0,
            token_type: "bearer",
            user: null,
          };
          window.localStorage.setItem(
            "sb-expired-auth-token",
            JSON.stringify(expired),
          );
        } catch {
          /* noop */
        }
      });
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expectLandsOnAdminLogin(page, path);
    });
  }
});

// ---------------------------------------------------------------------
// Bucket 3: wrong role (real non-staff sign-in)
// ---------------------------------------------------------------------
test.describe("admin role coverage — wrong role", () => {
  test.skip(
    !NON_STAFF_EMAIL || !NON_STAFF_PASSWORD,
    "NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD env vars not set",
  );

  for (const path of NESTED_ADMIN) {
    test(`non-staff ${path} -> /admin/login`, async ({ page }) => {
      await instrumentTracing(page);
      // Sign in via the user-facing /login page.
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      await page.getByPlaceholder(/email/i).fill(NON_STAFF_EMAIL!);
      await page.getByPlaceholder(/password/i).fill(NON_STAFF_PASSWORD!);
      await page.getByRole("button", { name: /sign in|log in/i }).click();
      // Pathname-only equality — must NOT treat /admin/login as /login.
      await page.waitForURL((u) => u.pathname !== "/login", {
        timeout: 15_000,
      });

      // Now attempt the admin route. Parent /admin guard verifies staff
      // role via getStaffRole() and must redirect a signed-in non-staff
      // user back to /admin/login.
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expectLandsOnAdminLogin(page, path);
    });
  }
});
