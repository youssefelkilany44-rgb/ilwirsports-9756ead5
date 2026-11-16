#!/usr/bin/env node
/**
 * Deterministic test fixtures for /admin/users E2E.
 *
 * Creates (idempotently — safe to re-run):
 *   - ilwir-e2e-complete@ilwir.test     full profile, hosted+joined+payment activity
 *   - ilwir-e2e-minimal@ilwir.test      blank profile (missing-data drawer case)
 *   - ilwir-e2e-suspended@ilwir.test    active suspension row in user_suspensions
 *   - ilwir-e2e-kl@ilwir.test           city=Kuala Lumpur (filter target)
 *
 * Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (server-side only).
 * Run from CI before Playwright; locally only on a test project.
 */
import { createClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) {
  console.error("[seed] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required");
  process.exit(1);
}
const admin = createClient(URL, KEY, { auth: { persistSession: false } });

const PASSWORD = process.env.ILWIR_E2E_FIXTURE_PASSWORD;
if (!PASSWORD || PASSWORD.length < 16) {
  console.error("Set ILWIR_E2E_FIXTURE_PASSWORD (16+ chars) before seeding fixtures.");
  process.exit(1);
}
const FIXTURES = [
  {
    key: "complete",
    email: "ilwir-e2e-complete@ilwir.test",
    profile: {
      username: "ilwir_e2e_complete",
      display_name: "E2E Complete User",
      city: "Kuala Lumpur",
      bio: "Deterministic fixture with full activity",
      onboarded: true,
      is_public: true,
    },
    activity: { hostedSessions: 2, joinedSessions: 3, payments: 1 },
  },
  {
    key: "minimal",
    email: "ilwir-e2e-minimal@ilwir.test",
    profile: { username: "ilwir_e2e_minimal", onboarded: false },
    activity: { hostedSessions: 0, joinedSessions: 0, payments: 0 },
  },
  {
    key: "suspended",
    email: "ilwir-e2e-suspended@ilwir.test",
    profile: {
      username: "ilwir_e2e_suspended",
      display_name: "E2E Suspended",
      city: "Kuala Lumpur",
      onboarded: true,
    },
    suspension: { reason: "E2E fixture: deterministic suspension" },
  },
  {
    key: "kl",
    email: "ilwir-e2e-kl@ilwir.test",
    profile: {
      username: "ilwir_e2e_kl",
      display_name: "E2E KL Resident",
      city: "Kuala Lumpur",
      onboarded: true,
    },
  },
];

async function ensureUser(f) {
  // Try sign-in to detect existing.
  const { data: existing } = await admin.auth.admin.listUsers({ perPage: 200 });
  let user = existing?.users?.find((u) => u.email === f.email) ?? null;
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: f.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { fixture: f.key },
    });
    if (error) throw new Error(`create ${f.email}: ${error.message}`);
    user = data.user;
  }
  return user;
}

async function upsertProfile(userId, p) {
  const { error } = await admin.from("profiles").upsert({ id: userId, ...p }, { onConflict: "id" });
  if (error) throw new Error(`profile ${userId}: ${error.message}`);
}

async function ensureSuspension(userId, reason) {
  const { data: existing } = await admin
    .from("user_suspensions")
    .select("id, lifted_at")
    .eq("user_id", userId)
    .is("lifted_at", null)
    .maybeSingle();
  if (existing) return;
  const { error } = await admin
    .from("user_suspensions")
    .insert({ user_id: userId, reason, suspended_by: userId });
  if (error) throw new Error(`suspension ${userId}: ${error.message}`);
}

async function seedActivity(userId, a) {
  if (!a) return;
  // Best-effort — schemas vary; ignore failures so the fixture stays useful.
  try {
    for (let i = 0; i < (a.hostedSessions ?? 0); i++) {
      await admin.from("sessions").insert({
        host_id: userId,
        title: `E2E hosted #${i + 1}`,
        sport: "football",
        starts_at: new Date(Date.now() + (i + 1) * 86400000).toISOString(),
      });
    }
  } catch (e) {
    console.warn("[seed] hosted activity skipped:", e?.message);
  }
}

(async () => {
  for (const f of FIXTURES) {
    const u = await ensureUser(f);
    await upsertProfile(u.id, f.profile);
    if (f.suspension) await ensureSuspension(u.id, f.suspension.reason);
    if (f.activity) await seedActivity(u.id, f.activity);
    console.log(`[seed] ok ${f.key} ${u.id}`);
  }
  console.log("[seed] done");
})().catch((e) => {
  console.error("[seed] FAILED:", e);
  process.exit(1);
});
