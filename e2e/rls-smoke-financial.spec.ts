import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * RLS smoke test: sign in as a normal user (NON_STAFF_E2E_*), verify that
 * SELECT on orders and participant_payments returns only own rows, and
 * that explicit lookups of other users' rows return empty (RLS-filtered),
 * not the row.
 *
 * Required env: VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY,
 *   NON_STAFF_E2E_EMAIL, NON_STAFF_E2E_PASSWORD, OTHER_USER_ID (uuid of
 *   a different user that has at least one row in either table).
 */
const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL!;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY!;
const email = process.env.NON_STAFF_E2E_EMAIL!;
const password = process.env.NON_STAFF_E2E_PASSWORD!;
const otherUserId = process.env.OTHER_USER_ID || "00000000-0000-0000-0000-000000000000";

test.describe("RLS smoke — orders & participant_payments", () => {
  test.skip(!url || !key || !email || !password, "missing E2E secrets");

  test("user can only see own rows", async () => {
    const sb = createClient(url, key, { auth: { persistSession: false } });
    const { data: auth, error: authErr } = await sb.auth.signInWithPassword({
      email,
      password,
    });
    expect(authErr, authErr?.message).toBeNull();
    const uid = auth!.user!.id;

    for (const table of ["orders", "participant_payments"] as const) {
      const own = await sb.from(table).select("user_id").limit(50);
      expect(own.error, `${table} own select: ${own.error?.message}`).toBeNull();
      for (const row of own.data ?? []) {
        expect(row.user_id).toBe(uid);
      }

      const other = await sb.from(table).select("id").eq("user_id", otherUserId);
      expect(other.error).toBeNull();
      expect(other.data ?? []).toHaveLength(0);
    }
  });
});
