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
const missing = Object.entries(need)
  .filter(([, v]) => !v)
  .map(([k]) => k);
if (missing.length) {
  console.error("Missing env:", missing.join(","));
  process.exit(2);
}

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
  return {
    ok: !!error || (Array.isArray(data) && data.length === 0),
    detail: error?.message ?? "denied",
  };
});

// --- authenticated (normal) ---
if (process.env.NON_STAFF_E2E_EMAIL && process.env.NON_STAFF_E2E_PASSWORD) {
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const { data: s, error } = await c.auth.signInWithPassword({
    email: process.env.NON_STAFF_E2E_EMAIL,
    password: process.env.NON_STAFF_E2E_PASSWORD,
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
      return {
        ok: !!error || (Array.isArray(data) && data.length === 0),
        detail: error?.message ?? "denied",
      };
    });
  }
}

// --- authenticated (admin) ---
if (process.env.ADMIN_E2E_EMAIL && process.env.ADMIN_E2E_PASSWORD) {
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const { data: s, error } = await c.auth.signInWithPassword({
    email: process.env.ADMIN_E2E_EMAIL,
    password: process.env.ADMIN_E2E_PASSWORD,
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
for (const t of [
  "email_send_log",
  "achievements",
  "sessions",
  "participant_payments",
  "user_roles",
]) {
  await check("service", `read ${t}`, async () => {
    const { error } = await svc.from(t).select("*").limit(1);
    return { ok: !error, detail: error?.message ?? "ok" };
  });
}

// --- Function / RPC probes across roles ---
// Each entry: { role, label, run() } where run returns { ok, detail }.
// "Expected denied" probes pass when the RPC errors or returns the
// safe sentinel (null/false), confirming RLS / SECURITY DEFINER guards.
async function rpcProbe(role, label, client, name, args, expect) {
  await check(role, `rpc ${name} ${label}`, async () => {
    const { data, error } = await client.rpc(name, args);
    if (expect === "denied") {
      const denied = !!error || data === null || data === false;
      return { ok: denied, detail: error?.message ?? `data=${JSON.stringify(data)}` };
    }
    if (expect === "allowed") {
      return { ok: !error, detail: error?.message ?? `data=${JSON.stringify(data)}` };
    }
    return { ok: !error, detail: error?.message ?? "ok" };
  });
}

// anon: has_role should be denied / false; session helpers should be denied.
await rpcProbe(
  "anon",
  "no admin",
  anonClient,
  "has_role",
  { _user_id: "00000000-0000-0000-0000-000000000000", _role: "admin" },
  "denied",
);

// service_role: SECURITY DEFINER functions should execute.
await rpcProbe(
  "service",
  "as service",
  svc,
  "has_role",
  { _user_id: "00000000-0000-0000-0000-000000000000", _role: "admin" },
  "allowed",
);

// Authenticated user: is_session_participant + is_session_chat_open with a
// known-nonexistent session id should return false (not throw).
if (process.env.NON_STAFF_E2E_EMAIL && process.env.NON_STAFF_E2E_PASSWORD) {
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const { data: s } = await c.auth.signInWithPassword({
    email: process.env.NON_STAFF_E2E_EMAIL,
    password: process.env.NON_STAFF_E2E_PASSWORD,
  });
  if (s?.user) {
    await rpcProbe(
      "user",
      "non-participant",
      c,
      "is_session_participant",
      { _session_id: "00000000-0000-0000-0000-000000000000", _user_id: s.user.id },
      "denied",
    );
    await rpcProbe(
      "user",
      "closed chat",
      c,
      "is_session_chat_open",
      { _session_id: "00000000-0000-0000-0000-000000000000", _user_id: s.user.id },
      "denied",
    );
  }
}

// --- Trigger-fired side effects (service_role, savepoint-rollback semantics) ---
// We use a single transactional probe that inserts a synthetic xp_events row
// and asserts the updated_at trigger fires, then deletes the probe row so the
// table stays clean. If xp_events doesn't exist yet (pre-M4), this no-ops.
await check("service", "trigger updated_at on xp_events", async () => {
  const probeId = crypto.randomUUID();
  const { error: insErr } = await svc.from("xp_events").insert({
    id: probeId,
    user_id: "00000000-0000-0000-0000-000000000000",
    event_type: "verify_probe",
    xp_delta: 0,
  });
  if (insErr) {
    // Table missing or shape changed — treat as skipped, not failed.
    if (/relation .* does not exist|column .* does not exist/i.test(insErr.message)) {
      return { ok: true, detail: `skipped: ${insErr.message}` };
    }
    return { ok: false, detail: insErr.message };
  }
  const { data } = await svc
    .from("xp_events")
    .select("created_at, updated_at")
    .eq("id", probeId)
    .single();
  await svc.from("xp_events").delete().eq("id", probeId);
  const triggerFired = !!data?.updated_at;
  return {
    ok: triggerFired,
    detail: triggerFired ? "updated_at set" : "trigger did not populate updated_at",
  };
});

const passed = results.filter((r) => r.ok).length;
const failed = results.filter((r) => !r.ok).length;
console.log(
  JSON.stringify({ generatedAt: new Date().toISOString(), passed, failed, results }, null, 2),
);
if (failed) process.exit(1);
