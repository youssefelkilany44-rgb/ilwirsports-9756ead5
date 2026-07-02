#!/usr/bin/env node
/**
 * Verify the Home feed carousels (clubs, sessions, tournaments, sponsors,
 * whatsapp_groups) return non-empty results for both anon and authenticated
 * roles. Uses the Data API directly (no server-fn RPC) so it can run
 * standalone from the shell.
 *
 * Usage:
 *   VITE_SUPABASE_URL=... VITE_SUPABASE_PUBLISHABLE_KEY=... \
 *   TEST_USER_EMAIL=... TEST_USER_PASSWORD=... \
 *   node scripts/verify-home-feed.mjs
 *
 * Exits 0 on success, 1 with a table-by-table breakdown on failure.
 */
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
if (!URL || !KEY) {
  console.error("Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY");
  process.exit(2);
}

const TABLES = ["clubs", "sessions", "tournaments", "sponsors", "whatsapp_groups"];

async function probe(client, label) {
  const failures = [];
  const summary = [];
  for (const table of TABLES) {
    const t0 = Date.now();
    const { count, error } = await client
      .from(table)
      .select("id", { count: "exact", head: true });
    const ms = Date.now() - t0;
    if (error) {
      failures.push({ table, code: error.code, message: error.message });
      summary.push(`  ✗ ${table.padEnd(16)} ${ms}ms  ${error.code ?? ""} ${error.message}`);
    } else if (!count || count === 0) {
      failures.push({ table, message: "returned 0 rows (expected seeded data)" });
      summary.push(`  ✗ ${table.padEnd(16)} ${ms}ms  0 rows`);
    } else {
      summary.push(`  ✓ ${table.padEnd(16)} ${ms}ms  ${count} rows`);
    }
  }
  console.log(`\n[${label}]`);
  console.log(summary.join("\n"));
  return failures;
}

const anon = createClient(URL, KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const anonFails = await probe(anon, "anon");

let authFails = [];
const email = process.env.TEST_USER_EMAIL;
const password = process.env.TEST_USER_PASSWORD;
if (email && password) {
  const authed = createClient(URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: signInErr } = await authed.auth.signInWithPassword({ email, password });
  if (signInErr) {
    console.error(`\nAuthenticated sign-in failed: ${signInErr.message}`);
    process.exit(1);
  }
  authFails = await probe(authed, "authenticated");
} else {
  console.log("\n[authenticated] skipped (set TEST_USER_EMAIL + TEST_USER_PASSWORD to enable)");
}

const all = [...anonFails.map((f) => ({ role: "anon", ...f })), ...authFails.map((f) => ({ role: "auth", ...f }))];
if (all.length > 0) {
  console.error(`\n❌ ${all.length} failure(s):`);
  for (const f of all) console.error(`   [${f.role}] ${f.table}: ${f.code ?? ""} ${f.message}`);
  process.exit(1);
}
console.log("\n✅ All carousels returned data for every role.");
