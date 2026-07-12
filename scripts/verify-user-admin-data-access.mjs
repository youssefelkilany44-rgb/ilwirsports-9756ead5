#!/usr/bin/env node
/**
 * Quick user/admin data-access verification.
 *
 * This script signs in with the same browser-safe public API used by the app
 * and exercises representative read/write paths that distinguish normal-user
 * access from admin access. It prints JSON and exits non-zero if any required
 * check fails.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const anonKey =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY;
const normalEmail = process.env.NON_STAFF_E2E_EMAIL;
const normalPassword = process.env.NON_STAFF_E2E_PASSWORD;
const adminEmail = process.env.ADMIN_E2E_EMAIL;
const adminPassword = process.env.ADMIN_E2E_PASSWORD;

const ENV_MAP = {
  url: "VITE_SUPABASE_URL (or SUPABASE_URL)",
  anonKey: "VITE_SUPABASE_PUBLISHABLE_KEY (or SUPABASE_PUBLISHABLE_KEY / SUPABASE_ANON_KEY)",
  normalEmail: "NON_STAFF_E2E_EMAIL",
  normalPassword: "NON_STAFF_E2E_PASSWORD",
  adminEmail: "ADMIN_E2E_EMAIL",
  adminPassword: "ADMIN_E2E_PASSWORD",
};
const required = { url, anonKey, normalEmail, normalPassword, adminEmail, adminPassword };
const missing = Object.entries(required)
  .filter(([, v]) => !v)
  .map(([k]) => k);
if (missing.length) {
  console.error("\n❌ verify:data-access is missing required environment variables:\n");
  for (const k of missing) console.error(`   • ${ENV_MAP[k]}`);
  console.error("\n📋 Ready-to-paste export block (fill in real values):\n");
  console.error("export VITE_SUPABASE_URL='https://<project-ref>.supabase.co'");
  console.error("export VITE_SUPABASE_PUBLISHABLE_KEY='<publishable-anon-key>'");
  console.error("export NON_STAFF_E2E_EMAIL='non-staff@example.com'");
  console.error("export NON_STAFF_E2E_PASSWORD='<password>'");
  console.error("export ADMIN_E2E_EMAIL='admin@example.com'");
  console.error("export ADMIN_E2E_PASSWORD='<password>'");
  console.error("\nThen re-run: npm run verify:data-access\n");
  process.exit(2);
}

function client() {
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function signIn(label, email, password) {
  const supabase = client();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user)
    throw new Error(`${label} sign-in failed: ${error?.message ?? "no user"}`);
  return { supabase, userId: data.user.id, email };
}

function classifyError(error) {
  if (!error) return null;
  const message = String(error.message ?? error);
  if (/permission denied/i.test(message)) return "PERMISSION_DENIED";
  if (/row-level security/i.test(message)) return "RLS_BLOCKED";
  if (/violates.*policy/i.test(message)) return "RLS_BLOCKED";
  return error.code ?? "ERROR";
}

async function check(label, required, fn) {
  try {
    const result = await fn();
    const ok = result.ok !== false;
    return { label, required, ok, ...result };
  } catch (error) {
    return {
      label,
      required,
      ok: false,
      code: classifyError(error),
      detail: String(error?.message ?? error),
    };
  }
}

async function expectNoError(query) {
  const { data, error, count } = await query;
  return {
    ok: !error,
    code: classifyError(error) ?? "OK",
    detail: error?.message ?? `ok (${Array.isArray(data) ? data.length : (count ?? 0)} row signal)`,
  };
}

async function runForNormal(ctx) {
  const { supabase, userId } = ctx;
  return [
    await check("normal: read own profile", true, () =>
      expectNoError(supabase.from("profiles").select("id, display_name").eq("id", userId).limit(1)),
    ),
    await check("normal: upsert own sport prefs", true, () =>
      expectNoError(
        supabase
          .from("user_sport_prefs")
          .upsert({ user_id: userId }, { onConflict: "user_id" })
          .select("user_id")
          .limit(1),
      ),
    ),
    await check("normal: read own private profile", true, () =>
      expectNoError(
        supabase.from("profiles_private").select("id, reminders_enabled").eq("id", userId).limit(1),
      ),
    ),
    await check("normal: write/delete prayer log", true, async () => {
      const today = new Date().toISOString().slice(0, 10);
      const up = await supabase
        .from("prayer_logs")
        .upsert(
          { user_id: userId, prayer_date: today, prayer: "fajr" },
          { onConflict: "user_id,prayer,prayer_date" },
        );
      if (up.error) return { ok: false, code: classifyError(up.error), detail: up.error.message };
      const del = await supabase
        .from("prayer_logs")
        .delete()
        .eq("user_id", userId)
        .eq("prayer_date", today)
        .eq("prayer", "fajr");
      return {
        ok: !del.error,
        code: classifyError(del.error) ?? "OK",
        detail: del.error?.message ?? "upsert/delete ok",
      };
    }),
    await check("normal: admin audit log is denied", true, async () => {
      const { data, error } = await supabase.from("admin_audit_log").select("id").limit(1);
      const denied = !!error || (Array.isArray(data) && data.length === 0);
      return {
        ok: denied,
        code: classifyError(error) ?? "DENIED_BY_EMPTY_RLS",
        detail: error?.message ?? "no admin rows visible",
      };
    }),
  ];
}

async function runForAdmin(ctx) {
  const { supabase, userId } = ctx;
  return [
    await check("admin: has admin/staff role", true, async () => {
      const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
      return {
        ok: !error && data === true,
        code: classifyError(error) ?? "OK",
        detail: error?.message ?? `has_role(admin)=${data}`,
      };
    }),
    await check("admin: read user_roles", true, () =>
      expectNoError(supabase.from("user_roles").select("user_id, role").limit(5)),
    ),
    await check("admin: read admin audit log", true, () =>
      expectNoError(supabase.from("admin_audit_log").select("id, action, created_at").limit(5)),
    ),
    await check("admin: read user sport prefs", true, () =>
      expectNoError(supabase.from("user_sport_prefs").select("user_id").limit(5)),
    ),
    await check("admin: read session/payment signal", true, () =>
      expectNoError(supabase.from("participant_payments").select("id, status").limit(5)),
    ),
  ];
}

const normal = await signIn("normal", normalEmail, normalPassword);
const admin = await signIn("admin", adminEmail, adminPassword);
const checks = [...(await runForNormal(normal)), ...(await runForAdmin(admin))];
const summary = {
  generatedAt: new Date().toISOString(),
  normalUser: normal.email,
  adminUser: admin.email,
  passed: checks.filter((c) => c.ok).length,
  failed: checks.filter((c) => !c.ok).length,
  checks,
};
console.log(JSON.stringify(summary, null, 2));
const requiredFailures = checks.filter((c) => c.required && !c.ok);
if (requiredFailures.length) process.exit(1);
