import { test, expect, request } from "@playwright/test";

/**
 * Regression: a fully onboarded user must never be bounced to /onboarding
 * — neither on hard refresh nor on a fresh login session. An incomplete
 * user (profile.onboarded = false) MUST still be redirected.
 */
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY;
const ONBOARDED_EMAIL = process.env.NON_STAFF_E2E_EMAIL;
const ONBOARDED_PASSWORD = process.env.NON_STAFF_E2E_PASSWORD;
const INCOMPLETE_EMAIL = process.env.INCOMPLETE_E2E_EMAIL;
const INCOMPLETE_PASSWORD = process.env.INCOMPLETE_E2E_PASSWORD;

async function seedSession(page: import("@playwright/test").Page, email: string, password: string) {
  const api = await request.newContext({
    baseURL: SUPABASE_URL,
    extraHTTPHeaders: { apikey: SUPABASE_KEY! },
  });
  const res = await api.post("/auth/v1/token?grant_type=password", {
    data: { email, password },
  });
  expect(res.ok(), `sign-in failed for ${email}`).toBeTruthy();
  const session = await res.json();
  const projectRef = new URL(SUPABASE_URL!).hostname.split(".")[0];
  const storageKey = `sb-${projectRef}-auth-token`;
  await page.addInitScript(
    ({ storageKey, session }) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(session));
      } catch {}
    },
    { storageKey, session },
  );
}

test.describe("onboarding redirect guard", () => {
  test.skip(
    !SUPABASE_URL || !SUPABASE_KEY || !ONBOARDED_EMAIL || !ONBOARDED_PASSWORD,
    "Missing Supabase / onboarded E2E env vars",
  );

  test("onboarded user stays on / after hard refresh", async ({ page }) => {
    await seedSession(page, ONBOARDED_EMAIL!, ONBOARDED_PASSWORD!);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    expect(page.url()).not.toMatch(/\/onboarding(\?|$|\/)/);
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(page.url()).not.toMatch(/\/onboarding(\?|$|\/)/);
  });

  test("incomplete user is redirected to /onboarding", async ({ page }) => {
    test.skip(
      !INCOMPLETE_EMAIL || !INCOMPLETE_PASSWORD,
      "INCOMPLETE_E2E_EMAIL / PASSWORD not configured",
    );
    await seedSession(page, INCOMPLETE_EMAIL!, INCOMPLETE_PASSWORD!);
    await page.goto("/");
    await page.waitForURL(/\/onboarding/, { timeout: 10_000 });
    expect(page.url()).toMatch(/\/onboarding/);
  });
});
