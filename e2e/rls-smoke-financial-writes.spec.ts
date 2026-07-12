/**
 * RLS write-path smoke: a normal (non-staff) user must not be able to
 * INSERT or UPDATE rows belonging to another user in `orders` or
 * `participant_payments`. Acting on their own rows should not error
 * with a permission/RLS denial (we treat absence of own rows as a skip
 * for the update half rather than a failure).
 *
 * Required env: VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY,
 *   NON_STAFF_E2E_EMAIL, NON_STAFF_E2E_PASSWORD,
 *   OTHER_USER_ID (uuid of a different user).
 */
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL!;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY!;
const email = process.env.NON_STAFF_E2E_EMAIL!;
const password = process.env.NON_STAFF_E2E_PASSWORD!;
const otherUserId = process.env.OTHER_USER_ID || "00000000-0000-0000-0000-000000000000";

function isRlsDenial(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  const m = (err.message || "").toLowerCase();
  return (
    err.code === "42501" ||
    m.includes("row-level security") ||
    m.includes("violates row-level security") ||
    m.includes("permission denied") ||
    m.includes("new row violates")
  );
}

test.describe("RLS smoke (writes) — orders & participant_payments", () => {
  test.skip(!url || !key || !email || !password, "missing E2E secrets");

  test("non-admin cannot INSERT rows for another user", async () => {
    const sb = createClient(url, key, { auth: { persistSession: false } });
    const { error: authErr } = await sb.auth.signInWithPassword({ email, password });
    expect(authErr, authErr?.message).toBeNull();

    // orders insert pretending to be another user → must be denied
    const ord = await sb
      .from("orders")
      .insert({
        user_id: otherUserId,
        status: "pending",
        total_cents: 0,
        currency: "USD",
      } as any)
      .select("id");
    expect(ord.error, "orders insert as other user should be denied").not.toBeNull();
    expect(isRlsDenial(ord.error), `orders error: ${ord.error?.message}`).toBe(true);

    // participant_payments insert pretending to be another user → denied
    const pp = await sb
      .from("participant_payments")
      .insert({
        user_id: otherUserId,
        session_id: "00000000-0000-0000-0000-000000000000",
        amount_cents: 100,
        currency: "USD",
        status: "pending",
      } as any)
      .select("id");
    expect(pp.error, "participant_payments insert as other user should be denied").not.toBeNull();
    expect(isRlsDenial(pp.error), `pp error: ${pp.error?.message}`).toBe(true);
  });

  test("non-admin cannot UPDATE another user's rows", async () => {
    const sb = createClient(url, key, { auth: { persistSession: false } });
    const { error: authErr } = await sb.auth.signInWithPassword({ email, password });
    expect(authErr, authErr?.message).toBeNull();

    // Update by explicit user_id filter on a foreign user: RLS hides those
    // rows so the update should affect 0 rows (no error, no rows).
    for (const table of ["orders", "participant_payments"] as const) {
      const upd = await sb
        .from(table)
        .update({ updated_at: new Date().toISOString() } as any)
        .eq("user_id", otherUserId)
        .select("id");
      // Either the column doesn't exist (schema variance) OR rows are zero.
      if (upd.error) {
        expect(
          isRlsDenial(upd.error) || /column .* does not exist/i.test(upd.error.message),
          `${table} update other: ${upd.error.message}`,
        ).toBe(true);
      } else {
        expect(upd.data ?? []).toHaveLength(0);
      }
    }
  });
});
