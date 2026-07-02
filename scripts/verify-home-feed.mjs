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

// ── CLI options ─────────────────────────────────────────────────────────────
// Usage flags:
//   --min-rows=N          minimum row count each carousel must return (default 1)
//   --verify-fixtures     probe with service-role first to confirm seed data
//                         actually exists before asserting per-role visibility
//                         (needs SUPABASE_SERVICE_ROLE_KEY)
//   --tables=a,b,c        override the table list to probe
const args = new Map(
  process.argv
    .slice(2)
    .filter((a) => a.startsWith("--"))
    .map((a) => {
      const [k, v = "true"] = a.replace(/^--/, "").split("=");
      return [k, v];
    }),
);
const MIN_ROWS = Math.max(1, Number(args.get("min-rows") ?? "1") || 1);
const VERIFY_FIXTURES = args.get("verify-fixtures") === "true";
const TABLES = (args.get("tables")?.split(",").map((s) => s.trim()).filter(Boolean)) ?? [
  "clubs",
  "sessions",
  "tournaments",
  "sponsors",
  "whatsapp_groups",
];

async function probe(client, label, { threshold = MIN_ROWS } = {}) {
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
    } else if (!count || count < threshold) {
      failures.push({
        table,
        message: `returned ${count ?? 0} rows (expected >= ${threshold})`,
      });
      summary.push(`  ✗ ${table.padEnd(16)} ${ms}ms  ${count ?? 0} rows (< ${threshold})`);
    } else {
      summary.push(`  ✓ ${table.padEnd(16)} ${ms}ms  ${count} rows`);
    }
  }
  console.log(`\n[${label}]`);
  console.log(summary.join("\n"));
  return failures;
}

// ── Step 0: (optional) verify seed fixtures exist via service-role ─────────
if (VERIFY_FIXTURES) {
  const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!svc) {
    console.error("--verify-fixtures requires SUPABASE_SERVICE_ROLE_KEY");
    process.exit(2);
  }
  const admin = createClient(URL, svc, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const fixtureFails = await probe(admin, "fixtures (service-role)", {
    threshold: MIN_ROWS,
  });
  if (fixtureFails.length > 0) {
    console.error(
      `\n❌ Seed fixtures missing — cannot assert per-role visibility. Seed the DB first.`,
    );
    for (const f of fixtureFails) console.error(`   ${f.table}: ${f.message}`);
    process.exit(1);
  }
  console.log(`\n✓ Fixtures present (>= ${MIN_ROWS} rows per table).`);
}

// ── Step 1: anon probe ─────────────────────────────────────────────────────
const anon = createClient(URL, KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const anonFails = await probe(anon, "anon");

// ── Step 2: authenticated probe (optional) ─────────────────────────────────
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

const all = [
  ...anonFails.map((f) => ({ role: "anon", ...f })),
  ...authFails.map((f) => ({ role: "auth", ...f })),
];
if (all.length > 0) {
  console.error(`\n❌ ${all.length} failure(s):`);
  for (const f of all) console.error(`   [${f.role}] ${f.table}: ${f.code ?? ""} ${f.message}`);
  process.exit(1);
}
console.log(`\n✅ All carousels returned >= ${MIN_ROWS} row(s) for every role.`);

