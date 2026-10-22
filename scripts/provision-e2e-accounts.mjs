#!/usr/bin/env node
/**
 * One-command provisioner for the E2E test accounts.
 *
 *   npm run provision:e2e-accounts
 *
 * What it does:
 *  1. Creates (or reuses) two Supabase Auth users — a NON_STAFF account and
 *     an ADMIN account — using the service-role key.
 *  2. Ensures the ADMIN account has a row in public.user_roles with role=admin.
 *  3. Ensures the NON_STAFF account does NOT have an admin row.
 *  4. Ensures both have a public.profiles row (if the table exists).
 *  5. Prints the env vars to export and the exact role-segregated checks
 *     that `npm run verify:data-access` will run against each account.
 *
 * Required env (server-side only — never commit these):
 *   SUPABASE_URL                  (or VITE_SUPABASE_URL)
 *   SUPABASE_SERVICE_ROLE_KEY     (admin key — never expose to the browser)
 *
 * Optional overrides:
 *   NON_STAFF_E2E_EMAIL           default: e2e-user@ilwirsports.app
 *   NON_STAFF_E2E_PASSWORD        auto-generated if unset
 *   ADMIN_E2E_EMAIL               default: e2e-admin@ilwirsports.app
 *   ADMIN_E2E_PASSWORD            auto-generated if unset
 */
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  console.error("Get the service role key from Lovable Cloud → Project Settings → API.");
  process.exit(2);
}

function genPassword() {
  return `E2E!${randomBytes(18).toString("base64url")}`;
}

const accounts = {
  non_staff: {
    label: "NON_STAFF_E2E",
    email: process.env.NON_STAFF_E2E_EMAIL || "e2e-user@ilwirsports.app",
    password: process.env.NON_STAFF_E2E_PASSWORD || genPassword(),
    isAdmin: false,
  },
  admin: {
    label: "ADMIN_E2E",
    email: process.env.ADMIN_E2E_EMAIL || "e2e-admin@ilwirsports.app",
    password: process.env.ADMIN_E2E_PASSWORD || genPassword(),
    isAdmin: true,
  },
};

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

async function ensureUser({ label, email, password, isAdmin }) {
  // Look up existing user by email (admin.listUsers is paginated; we filter).
  let userId = null;
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`[${label}] listUsers failed: ${error.message}`);
    const hit = data.users.find((u) => (u.email || "").toLowerCase() === email.toLowerCase());
    if (hit) {
      userId = hit.id;
      break;
    }
    if (data.users.length < 200) break;
  }

  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { e2e: true, role_label: label },
    });
    if (error) throw new Error(`[${label}] createUser failed: ${error.message}`);
    userId = data.user.id;
    console.log(`  ✓ created ${label} (${email})`);
  } else {
    // Reset password to the one we know, so the verifier can sign in.
    const { error } = await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
    });
    if (error) throw new Error(`[${label}] updateUser failed: ${error.message}`);
    console.log(`  ✓ reused ${label} (${email}) and reset password`);
  }

  // Profile row (only if the table exists & has a user_id column).
  const { error: pErr } = await admin
    .from("profiles")
    .upsert({ user_id: userId, display_name: email.split("@")[0] }, { onConflict: "user_id" });
  if (pErr && !/relation .* does not exist|column .* does not exist/i.test(pErr.message)) {
    console.warn(`  ! profiles upsert skipped for ${label}: ${pErr.message}`);
  }

  // Role row.
  if (isAdmin) {
    const { error: rErr } = await admin
      .from("user_roles")
      .upsert({ user_id: userId, role: "admin" }, { onConflict: "user_id,role" });
    if (rErr) throw new Error(`[${label}] grant admin role failed: ${rErr.message}`);
    console.log(`  ✓ granted role=admin to ${label}`);
  } else {
    const { error: rErr } = await admin
      .from("user_roles")
      .delete()
      .eq("user_id", userId)
      .eq("role", "admin");
    if (rErr) console.warn(`  ! could not strip admin from ${label}: ${rErr.message}`);
    else console.log(`  ✓ confirmed ${label} has NO admin role`);
  }

  return userId;
}

// Deterministic reset: wipe per-user prerequisite data before reseeding so the
// smoke test always starts from a known-empty state. Enabled by default in CI
// and via --reset / RESET_E2E_DATA=1. Use --no-reset to skip.
const RESET =
  process.argv.includes("--reset") ||
  process.env.RESET_E2E_DATA === "1" ||
  (!!process.env.CI && !process.argv.includes("--no-reset"));

const RESET_TABLES = [
  "session_participants",
  "session_messages",
  "sessions",
  "chat_messages",
  "chat_participants",
  "chats",
  "match_requests",
  "club_memberships",
  "store_cart_items",
  "store_orders",
  "store_reviews",
  "analytics_events",
  "user_sport_prefs",
];

// In CI, a missing prerequisite table is a hard failure — we cannot guarantee
// a deterministic starting state otherwise. Locally, log and continue.
const REQUIRED_TABLES_CI = ["sessions", "chat_messages", "analytics_events", "user_sport_prefs"];

async function resetUserData(userId, label) {
  const missing = new Set();
  for (const table of RESET_TABLES) {
    let tableMissing = false;
    for (const col of ["user_id", "host_id"]) {
      const { error } = await admin.from(table).delete().eq(col, userId);
      if (error && /column .* does not exist/i.test(error.message)) continue;
      if (error && /relation .* does not exist/i.test(error.message)) {
        tableMissing = true;
        break;
      }
      if (error) console.warn(`  ! reset ${table}.${col} for ${label}: ${error.message}`);
    }
    if (tableMissing) missing.add(table);
  }
  if (missing.size) {
    const required = [...missing].filter((t) => REQUIRED_TABLES_CI.includes(t));
    if (required.length && process.env.CI) {
      console.error(
        `FATAL: required tables missing in CI for ${label}: ${required.join(", ")}. ` +
          `Apply pending migrations before running the smoke test.`,
      );
      process.exit(3);
    }
    console.warn(`  ! missing tables for ${label} (skipped): ${[...missing].join(", ")}`);
  }
  console.log(`  ✓ reset prerequisite data for ${label}`);
}

console.log("\nProvisioning E2E test accounts…");
const userIds = {};
for (const key of Object.keys(accounts)) {
  userIds[key] = await ensureUser(accounts[key]);
}
if (RESET) {
  console.log("\nResetting per-user prerequisite data (deterministic mode)…");
  for (const key of Object.keys(accounts)) {
    await resetUserData(userIds[key], accounts[key].label);
  }
} else {
  console.log("\nSkipping data reset (pass --reset or set RESET_E2E_DATA=1 to enable).");
}

console.log("\n────────────────────────────────────────────────");
console.log(" Export these env vars to run npm run verify:data-access:");
console.log("────────────────────────────────────────────────");
for (const a of Object.values(accounts)) {
  console.log(`export ${a.label}_EMAIL='${a.email}'`);
  // Password intentionally not printed (would leak into CI logs). Set it from your secret store.
  console.log(`# ${a.label}_PASSWORD: set from your secret store (not printed)`);
}

console.log("\n────────────────────────────────────────────────");
console.log(" Role checks that verify:data-access will run:");
console.log("────────────────────────────────────────────────");
console.log(" NON_STAFF account (no admin role) — MUST pass:");
console.log("   • read own profile");
console.log("   • read/update own user_sport_prefs");
console.log("   • read public community feed");
console.log(" NON_STAFF account — MUST be DENIED:");
console.log("   • SELECT from admin_audit_log");
console.log("   • UPDATE on another user's profile row");
console.log("   • INSERT into admin-only tables (announcements, features…)");
console.log("");
console.log(" ADMIN account (has user_roles.role='admin') — MUST pass:");
console.log("   • everything the NON_STAFF account can do");
console.log("   • SELECT admin_audit_log");
console.log("   • INSERT / UPDATE on admin-managed tables");
console.log("   • call has_role(auth.uid(), 'admin') → true");
console.log("────────────────────────────────────────────────\n");

console.log("Next: npm run verify:data-access");
