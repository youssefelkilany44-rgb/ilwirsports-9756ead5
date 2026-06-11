#!/usr/bin/env node
/**
 * Snapshot every RLS-enabled public table and its policy count.
 *
 * Two data sources are supported:
 *   1. Direct Postgres via psql (PGHOST / DATABASE_URL) — used on user-owned
 *      Supabase projects.
 *   2. Lovable Cloud edge function `rls-policy-audit` — used when only
 *      AUDIT_FN_URL + RLS_AUDIT_TOKEN are available (no DB creds).
 *
 * Writes JSON + Markdown to db-audit-results/. Exits 1 when any non-
 * allowlisted RLS-enabled table has zero policies, UNLESS the caller sets
 * FAIL_ON_REGRESSION=false (report-only mode).
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const OUT = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "db-audit-results";
const FAIL = (process.env.FAIL_ON_REGRESSION ?? "true").toLowerCase() !== "false";
const __dirname = dirname(fileURLToPath(import.meta.url));
const ALLOWLIST_PATH = join(__dirname, "rls-allowlist.json");

let allowlist = [];
if (existsSync(ALLOWLIST_PATH)) {
  allowlist = JSON.parse(readFileSync(ALLOWLIST_PATH, "utf8"));
}
const allowMap = new Map(allowlist.map((e) => [e.table, e.reason]));

async function fetchRows() {
  if (process.env.AUDIT_FN_URL && process.env.RLS_AUDIT_TOKEN) {
    const res = await fetch(process.env.AUDIT_FN_URL, {
      method: "GET",
      headers: { "x-audit-token": process.env.RLS_AUDIT_TOKEN },
    });
    if (!res.ok) throw new Error(`edge fn ${res.status}: ${await res.text()}`);
    const body = await res.json();
    return body.rows ?? [];
  }
  if (process.env.PGHOST || process.env.DATABASE_URL) {
    const sql = `
      SELECT json_agg(row_to_json(t) ORDER BY t.relname) FROM (
        SELECT c.relname,
               COUNT(p.policyname)::int AS policy_count,
               c.relrowsecurity AS rls_enabled
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        LEFT JOIN pg_policies p ON p.schemaname='public' AND p.tablename=c.relname
        WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relrowsecurity
        GROUP BY c.relname, c.relrowsecurity
      ) t;`;
    const res = spawnSync("psql", ["-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" });
    if (res.status !== 0) throw new Error(res.stderr || res.stdout);
    return JSON.parse(res.stdout.trim() || "[]");
  }
  throw new Error("Provide AUDIT_FN_URL + RLS_AUDIT_TOKEN (Lovable Cloud) or PGHOST/DATABASE_URL (user-owned Supabase).");
}

const rows = await fetchRows();
const zero = rows.filter((r) => r.policy_count === 0 && !allowMap.has(r.relname));
const allowlisted = rows.filter((r) => allowMap.has(r.relname));
const generatedAt = new Date().toISOString();

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/zero-policy-snapshot.json`, JSON.stringify({
  generatedAt, totalRlsTables: rows.length,
  zeroPolicyRegressions: zero,
  allowlisted: allowlist,
  rows,
}, null, 2) + "\n");

const lines = [
  `# Zero-policy snapshot`,
  `Generated: ${generatedAt}`,
  `RLS-enabled public tables: ${rows.length}`,
  `Mode: ${FAIL ? "ENFORCING" : "REPORT-ONLY"}`,
  ``,
  `## Allowlisted (intentionally zero-policy)`,
  allowlisted.length
    ? allowlisted.map((r) => `- \`${r.relname}\` — ${allowMap.get(r.relname)}`).join("\n")
    : "_None_",
  ``,
  `## Regressions (RLS on, zero policies, NOT allowlisted)`,
  zero.length ? zero.map((r) => `- \`${r.relname}\``).join("\n") : "None ✅",
  ``,
  `## Policy counts`,
  `| Table | Policies | Allowlist reason |`,
  `| --- | ---: | --- |`,
  ...rows.map((r) => `| ${r.relname} | ${r.policy_count} | ${allowMap.get(r.relname) ?? ""} |`),
];
writeFileSync(`${OUT}/zero-policy-snapshot.md`, lines.join("\n") + "\n");

console.log(`zero-policy regressions: ${zero.length}${zero.length ? " → " + zero.map((r) => r.relname).join(", ") : ""}`);
console.log(`mode: ${FAIL ? "ENFORCING" : "REPORT-ONLY"}`);
if (zero.length && FAIL) process.exit(1);
process.exit(0);
