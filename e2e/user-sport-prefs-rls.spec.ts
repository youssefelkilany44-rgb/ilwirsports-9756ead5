import { test, expect, request } from "@playwright/test";

/**
 * Verifies that a signed-in user can insert AND update a row in
 * `user_sport_prefs` without triggering the row-level security policy
 * we just patched. Uses the Supabase REST API directly (no UI) so the
 * test stays fast and is independent of the onboarding flow.
 */
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY;
const EMAIL = process.env.NON_STAFF_E2E_EMAIL;
const PASSWORD = process.env.NON_STAFF_E2E_PASSWORD;

test.describe("user_sport_prefs RLS", () => {
  test.skip(
    !SUPABASE_URL || !SUPABASE_KEY || !EMAIL || !PASSWORD,
    "Missing Supabase / E2E user env vars",
  );

  test("signed-in user can upsert their own preferences", async () => {
    const api = await request.newContext({
      baseURL: SUPABASE_URL,
      extraHTTPHeaders: { apikey: SUPABASE_KEY! },
    });
    const signIn = await api.post("/auth/v1/token?grant_type=password", {
      data: { email: EMAIL, password: PASSWORD },
    });
    expect(signIn.ok(), `sign-in failed: ${await signIn.text()}`).toBeTruthy();
    const { access_token, user } = await signIn.json();

    const upsert = await api.post("/rest/v1/user_sport_prefs", {
      headers: {
        Authorization: `Bearer ${access_token}`,
        Prefer: "resolution=merge-duplicates,return=representation",
        "Content-Type": "application/json",
      },
      data: {
        user_id: user.id,
        favorite_sport_ids: [],
        skill_level: "any",
        preferred_distance_km: 10,
        preferred_time_bands: ["evening"],
        barakah_mode: false,
        updated_at: new Date().toISOString(),
      },
    });
    const body = await upsert.text();
    expect(upsert.status(), `upsert failed: ${body}`).toBeLessThan(300);
    expect(body).not.toMatch(/row-level security/i);
  });
});
