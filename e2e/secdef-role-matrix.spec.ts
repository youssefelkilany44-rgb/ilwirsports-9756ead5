/**
 * SECDEF role matrix — signs in as host, member, and service role and asserts
 * which SECURITY DEFINER functions are callable + that denials surface as the
 * documented user-friendly strings.
 *
 * Required env (see docs/e2e-required-secrets.md):
 *   E2E_SUPABASE_URL, E2E_SUPABASE_ANON_KEY, E2E_SUPABASE_SERVICE_ROLE_KEY,
 *   E2E_HOST_EMAIL/PASSWORD, E2E_MEMBER_EMAIL/PASSWORD, E2E_TEST_SESSION_ID
 */
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.E2E_SUPABASE_URL!;
const ANON = process.env.E2E_SUPABASE_ANON_KEY!;
const SERVICE = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY!;
const SESSION_ID =
  process.env.E2E_TEST_SESSION_ID ?? "00000000-0000-0000-0000-000000000000";

const need = (k: string) => {
  if (!process.env[k]) test.skip(true, `missing ${k}`);
};

async function signedClient(email: string, password: string) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

test.describe("SECDEF role matrix", () => {
  test.beforeAll(() => {
    [
      "E2E_SUPABASE_URL",
      "E2E_SUPABASE_ANON_KEY",
      "E2E_SUPABASE_SERVICE_ROLE_KEY",
      "E2E_HOST_EMAIL",
      "E2E_HOST_PASSWORD",
      "E2E_MEMBER_EMAIL",
      "E2E_MEMBER_PASSWORD",
    ].forEach(need);
  });

  test("anon cannot call any privileged SECDEF", async () => {
    const c = createClient(URL, ANON, { auth: { persistSession: false } });
    for (const fn of [
      "admin_broadcast_notification",
      "deploy_store_live",
      "storage_collect_orphans",
      "join_session",
    ]) {
      const { error } = await c.rpc(fn as any, {} as any);
      expect(error, `${fn} should reject anon`).toBeTruthy();
      const msg = (error?.message ?? "").toLowerCase();
      expect(
        /permission denied|not authenticated|jwt|unauthorized/.test(msg),
        `unexpected anon error for ${fn}: ${error?.message}`,
      ).toBe(true);
    }
  });

  test("member is denied host-only ops with friendly message", async () => {
    const c = await signedClient(
      process.env.E2E_MEMBER_EMAIL!,
      process.env.E2E_MEMBER_PASSWORD!,
    );
    const hostOnly = [
      "host_lock_chat",
      "host_end_chat",
      "host_unlock_chat",
      "host_revoke_qr",
    ];
    for (const fn of hostOnly) {
      const { error } = await c.rpc(fn as any, { p_session_id: SESSION_ID });
      expect(error, `${fn} should deny member`).toBeTruthy();
      expect(
        /only host|only the host|not allowed|not authorized/i.test(
          error?.message ?? "",
        ),
        `${fn} denial should be friendly, got: ${error?.message}`,
      ).toBe(true);
    }
  });

  test("host can call host-only ops on own session", async () => {
    const c = await signedClient(
      process.env.E2E_HOST_EMAIL!,
      process.env.E2E_HOST_PASSWORD!,
    );
    const { error } = await c.rpc("host_lock_chat" as any, {
      p_session_id: SESSION_ID,
    });
    // either OK, or a domain error (already locked / chat archived) — never a
    // raw permission error.
    if (error) {
      expect(
        /already|archived|locked|not allowed/i.test(error.message),
        `host got unexpected error: ${error.message}`,
      ).toBe(true);
    }
  });

  test("authenticated cannot call service-role-only ops", async () => {
    const c = await signedClient(
      process.env.E2E_MEMBER_EMAIL!,
      process.env.E2E_MEMBER_PASSWORD!,
    );
    for (const fn of [
      "admin_broadcast_notification",
      "deploy_store_live",
      "storage_collect_orphans",
      "send_weekly_plan_reminders",
    ]) {
      const { error } = await c.rpc(fn as any, {} as any);
      expect(error, `${fn} should deny authenticated`).toBeTruthy();
      expect(
        /permission denied|not allowed|admin access required/i.test(
          error?.message ?? "",
        ),
      ).toBe(true);
    }
  });

  test("service role can invoke admin jobs", async () => {
    const c = createClient(URL, SERVICE, { auth: { persistSession: false } });
    const { error } = await c.rpc("verification_stats" as any, {} as any);
    // verification_stats returns a row set; should not error for service role.
    expect(error?.message ?? null).toBeNull();
  });
});
