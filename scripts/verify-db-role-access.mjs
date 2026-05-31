#!/usr/bin/env node
/**
 * Post-reassignment role read/write verification.
 *
 * Exercises anon, authenticated (normal + admin), and service_role against
 * a representative set of tables to confirm RLS policies behave as expected.
 *
 * Required env:
 *   SUPABASE_URL (or VITE_SUPABASE_URL)
 *   SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY)
 *   SUPABASE_SERVICE_ROLE_KEY
 *   NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD
 *   ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const anon = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const need = { url, anon, svcKey };
const missing = Object.entries(need).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) { console.error("Missing env:", missing.join(",")); process.exit(2); }

const results = [];
async function check(role, label, fn) {
  try {
    const r = await fn();
    results.push({ role, label, ok: r.ok !== false, detail: r.detail ?? "ok" });
  } catch (e) {
    results.push({ role, label, ok: false, detail: String(e?.message ?? e) });
  }
}

// --- anon ---
const anonClient = createClient(url, anon, { auth: { persistSession: false } });
await check("anon", "read feature_flags", async () => {
  const { error } = await anonClient.from("feature_flags").select("*").limit(1);
  return { ok: !error, detail: error?.message ?? "ok" };
});
await check("anon", "blocked from profiles_private", async () => {
  const { data, error } = await anonClient.from("profiles_private").select("id").limit(1);
  return { ok: !!error || (Array.isArray(data) && data.length === 0), detail: error?.message ?? "denied" };
});

// --- authenticated (normal) ---
if (process.env.NON_STAFF_E2E_EMAIL && process.env.NON_STAFF_E2E_PASSWORD) {
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const { data: s, error } = await c.auth.signInWithPassword({
    email: process.env.NON_STAFF_E2E_EMAIL, password: process.env.NON_STAFF_E2E_PASSWORD,
  });
  if (error) results.push({ role: "user", label: "signin", ok: false, detail: error.message });
  else {
    const uid = s.user.id;
    await check("user", "read own profile", async () => {
      const { error } = await c.from("profiles").select("id").eq("id", uid).limit(1);
      return { ok: !error, detail: error?.message ?? "ok" };
    });
    await check("user", "admin_audit_log denied", async () => {
      const { data, error } = await c.from("admin_audit_log").select("id").limit(1);
      return { ok: !!error || (Array.isArray(data) && data.length === 0), detail: error?.message ?? "denied" };
    });
  }
}

// --- authenticated (admin) ---
if (process.env.ADMIN_E2E_EMAIL && process.env.ADMIN_E2E_PASSWORD) {
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const { data: s, error } = await c.auth.signInWithPassword({
    email: process.env.ADMIN_E2E_EMAIL, password: process.env.ADMIN_E2E_PASSWORD,
  });
  if (error) results.push({ role: "admin", label: "signin", ok: false, detail: error.message });
  else {
    await check("admin", "read admin_audit_log", async () => {
      const { error } = await c.from("admin_audit_log").select("id").limit(1);
      return { ok: !error, detail: error?.message ?? "ok" };
    });
    await check("admin", "has_role(admin)=true", async () => {
      const { data, error } = await c.rpc("has_role", { _user_id: s.user.id, _role: "admin" });
      return { ok: !error && data === true, detail: error?.message ?? `has_role=${data}` };
    });
  }
}

// --- service_role ---
const svc = createClient(url, svcKey, { auth: { persistSession: false } });
for (const t of ["email_send_log", "achievements", "sessions", "participant_payments", "user_roles"]) {
  await check("service", `read ${t}`, async () => {
    const { error } = await svc.from(t).select("*").limit(1);
    return { ok: !error, detail: error?.message ?? "ok" };
  });
}

const passed = results.filter((r) => r.ok).length;
const failed = results.filter((r) => !r.ok).length;
console.log(JSON.stringify({ generatedAt: new Date().toISOString(), passed, failed, results }, null, 2));
if (failed) process.exit(1);
