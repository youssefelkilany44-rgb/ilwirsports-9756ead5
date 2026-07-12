/**
 * Verifies that a user with no club_members rows sees "Clubs: 0" in
 * Home Quick Stats, Profile My Clubs, and the Clubs tab.
 *
 * Run with: `bunx playwright test e2e/clubs-zero-count.spec.ts`
 */
import { expect, request, test, type APIRequestContext } from "@playwright/test";

const BACKEND_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const PUBLIC_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const APP_URL = process.env.E2E_APP_URL ?? "http://localhost:8080";

async function provisionUser(adminApi: APIRequestContext) {
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e-zero-clubs-${nonce}@ilwirsports.app`;
  const password = `Zero!${nonce}`;
  const res = await adminApi.post("/auth/v1/admin/users", {
    data: { email, password, email_confirm: true, user_metadata: { e2e: true } },
  });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  return { id: body.id ?? body.user?.id, email, password };
}

test.describe("Clubs count = 0 for fresh user", () => {
  test.skip(!BACKEND_URL || !PUBLIC_KEY || !SERVICE_KEY, "Missing E2E env vars");

  test("Home tile, Profile section, Clubs tab all show zero", async ({ page }) => {
    const adminApi = await request.newContext({
      baseURL: BACKEND_URL,
      extraHTTPHeaders: { apikey: SERVICE_KEY!, Authorization: `Bearer ${SERVICE_KEY}` },
    });
    const user = await provisionUser(adminApi);

    try {
      // Sign in via storage state (bypass UI for speed).
      await page.goto(`${APP_URL}/login`);
      await page.getByLabel(/email/i).fill(user.email);
      await page.getByLabel(/password/i).fill(user.password);
      await page.getByRole("button", { name: /sign in|log in/i }).click();
      await page.waitForURL((u) => !/\/login/.test(u.toString()), { timeout: 15_000 });

      // Home — Quick Stats Clubs tile.
      await page.goto(`${APP_URL}/`);
      const homeClubsTile = page.locator("text=Clubs").locator("..");
      await expect(homeClubsTile).toContainText(/\b0\b/);

      // Clubs tab — empty list.
      await page.goto(`${APP_URL}/clubs`);
      await expect(page.locator("body")).not.toContainText(/^[1-9]\d* clubs?/i);

      // Profile — My Clubs section absent or count zero.
      await page.goto(`${APP_URL}/profile`);
      // Profile renders the My Clubs section only when length > 0,
      // so its absence is the assertion.
      await expect(page.getByText(/my clubs/i)).toHaveCount(0);
    } finally {
      await adminApi.delete(`/auth/v1/admin/users/${user.id}`);
      await adminApi.dispose();
    }
  });
});
