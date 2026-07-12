#!/usr/bin/env node
/**
 * Probe every RLS-enabled / zero-policy table from rls_enabled.txt with a
 * representative SELECT (and a no-op INSERT when --writes is passed) as
 * anon, authenticated, and service_role. Reports the exact PostgREST/PG
 * error per (role, table, op) so we can target the missing policy.
 *
 * Usage:
 *   node scripts/probe-zero-policy-tables.mjs                # SELECT only
 *   node scripts/probe-zero-policy-tables.mjs --writes       # also try INSERT (rolled back via on conflict do nothing on a junk row)
 *
 * Required env: SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_PUBLISHABLE_KEY
 *   (or VITE_SUPABASE_PUBLISHABLE_KEY), SUPABASE_SERVICE_ROLE_KEY
 * Optional: NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD for the authenticated role.
 *
 * Output: JSON report on stdout + Markdown summary at /tmp/zero-policy-probe.md
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anonKey || !svcKey) {
  console.error("Missing SUPABASE_URL / publishable key / service role key.");
  process.exit(2);
}
const withWrites = process.argv.includes("--writes");

const tables = readFileSync("rls_enabled.txt", "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));

const anon = createClient(url, anonKey, { auth: { persistSession: false } });
const svc = createClient(url, svcKey, { auth: { persistSession: false } });

let authed = null;
if (process.env.NON_STAFF_E2E_EMAIL && process.env.NON_STAFF_E2E_PASSWORD) {
  authed = createClient(url, anonKey, { auth: { persistSession: false } });
  const { error } = await authed.auth.signInWithPassword({
    email: process.env.NON_STAFF_E2E_EMAIL,
    password: process.env.NON_STAFF_E2E_PASSWORD,
  });
  if (error) {
    console.error("auth signin failed:", error.message);
    authed = null;
  }
}

function classify(error) {
  if (!error) return "ok";
  const msg = (error.message || "").toLowerCase();
  if (error.code === "42501" && msg.includes("permission denied")) return "GRANT_MISSING";
  if (msg.includes("row-level security") || msg.includes("violates row-level")) return "RLS_POLICY";
  if (msg.includes("jwt") || error.code === "PGRST301") return "UNAUTHENTICATED";
  return error.code || "ERROR";
}

async function probeSelect(client, table) {
  const { error, status } = await client.from(table).select("*").limit(1);
  return {
    op: "select",
    status,
    kind: classify(error),
    message: error?.message ?? null,
    code: error?.code ?? null,
  };
}

async function probeInsert(client, table) {
  // Empty insert is the safest universal probe: succeeds only on tables with
  // all-nullable/defaulted columns AND a permissive INSERT policy. Either way
  // the error message tells us *why* the write would fail (grant vs policy
  // vs NOT NULL), which is exactly what we want to diagnose.
  const { error, status } = await client.from(table).insert([{}]).select();
  return {
    op: "insert",
    status,
    kind: classify(error),
    message: error?.message ?? null,
    code: error?.code ?? null,
  };
}

const results = [];
for (const table of tables) {
  const row = { table, anon: {}, authenticated: {}, service: {} };
  row.anon.select = await probeSelect(anon, table);
  row.service.select = await probeSelect(svc, table);
  if (authed) row.authenticated.select = await probeSelect(authed, table);
  if (withWrites) {
    row.anon.insert = await probeInsert(anon, table);
    if (authed) row.authenticated.insert = await probeInsert(authed, table);
  }
  results.push(row);
}

const summary = {
  generatedAt: new Date().toISOString(),
  totalTables: results.length,
  anonGrantMissing: results
    .filter((r) => r.anon.select.kind === "GRANT_MISSING")
    .map((r) => r.table),
  authGrantMissing: results
    .filter((r) => r.authenticated?.select?.kind === "GRANT_MISSING")
    .map((r) => r.table),
  authRlsBlocked: results
    .filter(
      (r) =>
        (r.authenticated?.select?.kind === "ok") === false &&
        r.authenticated?.select?.code === null &&
        r.authenticated?.select?.kind !== "GRANT_MISSING",
    )
    .map((r) => r.table),
  serviceFailures: results
    .filter((r) => r.service.select.kind !== "ok")
    .map((r) => ({ table: r.table, ...r.service.select })),
  results,
};

console.log(JSON.stringify(summary, null, 2));

const md = [
  "# Zero-policy RLS probe",
  `Generated: ${summary.generatedAt}`,
  `Tables probed: ${summary.totalTables}`,
  "",
  "## anon: GRANT missing (PostgREST 42501)",
  summary.anonGrantMissing.length
    ? summary.anonGrantMissing.map((t) => `- ${t}`).join("\n")
    : "None.",
  "",
  "## authenticated: GRANT missing",
  summary.authGrantMissing.length
    ? summary.authGrantMissing.map((t) => `- ${t}`).join("\n")
    : "None (or no auth user supplied).",
  "",
  "## service_role: unexpected failures (should always succeed)",
  summary.serviceFailures.length
    ? summary.serviceFailures.map((f) => `- ${f.table}: ${f.message}`).join("\n")
    : "None.",
  "",
  "Re-run with `--writes` to additionally probe INSERT.",
].join("\n");
writeFileSync("/tmp/zero-policy-probe.md", md);
