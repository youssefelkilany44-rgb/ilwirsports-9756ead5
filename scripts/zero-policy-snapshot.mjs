#!/usr/bin/env node
/**
 * Snapshot every RLS-enabled public table and its policy count.
 *
 * Sources:
 *   1. Direct Postgres via psql (PGHOST / DATABASE_URL) — user-owned Supabase.
 *   2. Lovable Cloud edge function `rls-policy-audit` (AUDIT_FN_URL +
 *      RLS_AUDIT_TOKEN) — no DB creds needed.
 *
 * Writes JSON + CSV + Markdown to db-audit-results/.
 *
 * Configurable via env vars:
 *   FAIL_ON_REGRESSION   "true" | "false"   default "true"
 *   REGRESSION_THRESHOLD integer            max allowed zero-policy regressions
 *                                           before exit 1. Default 0.
 *   ALLOWLIST_PATH       path to JSON       default scripts/rls-allowlist.json
 *   BASELINE_PATH        path to previous   optional, used to compute diff
 *                        snapshot JSON
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const OUT = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "db-audit-results";
const FAIL = (process.env.FAIL_ON_REGRESSION ?? "true").toLowerCase() !== "false";
const THRESHOLD = Number.parseInt(process.env.REGRESSION_THRESHOLD ?? "0", 10);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ALLOWLIST_PATH = process.env.ALLOWLIST_PATH
  ? resolve(process.env.ALLOWLIST_PATH)
  : join(__dirname, "rls-allowlist.json");
const BASELINE_PATH = process.env.BASELINE_PATH ? resolve(process.env.BASELINE_PATH) : null;
const HISTORY_PATH = process.env.HISTORY_PATH ? resolve(process.env.HISTORY_PATH) : null;
const SLACK_WEBHOOK = process.env.SLACK_DB_MIGRATION_WEBHOOK ?? "";

// Resolved-config banner (visible in CI logs)
console.log("── zero-policy-snapshot config ─────────────────────────────");
console.log(`  FAIL_ON_REGRESSION   = ${FAIL}`);
console.log(`  REGRESSION_THRESHOLD = ${THRESHOLD}`);
console.log(`  ALLOWLIST_PATH       = ${ALLOWLIST_PATH}`);
console.log(`  BASELINE_PATH        = ${BASELINE_PATH ?? "(none)"}`);
console.log(`  HISTORY_PATH         = ${HISTORY_PATH ?? "(none)"}`);
console.log(`  SLACK notifications  = ${SLACK_WEBHOOK ? "enabled" : "disabled"}`);
console.log("─────────────────────────────────────────────────────────────");

let allowlist = [];
if (existsSync(ALLOWLIST_PATH)) allowlist = JSON.parse(readFileSync(ALLOWLIST_PATH, "utf8"));
const allowMap = new Map(allowlist.map((e) => [e.table, e.reason]));

async function fetchRows() {
  if (process.env.AUDIT_FN_URL && process.env.RLS_AUDIT_TOKEN) {
    const res = await fetch(process.env.AUDIT_FN_URL, {
      method: "GET",
      headers: { "x-audit-token": process.env.RLS_AUDIT_TOKEN },
    });
    if (!res.ok) throw new Error(`edge fn ${res.status}: ${await res.text()}`);
    return (await res.json()).rows ?? [];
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

// Diff vs baseline
let baseline = null;
let newRegressions = [];
let resolvedRegressions = [];
if (BASELINE_PATH && existsSync(BASELINE_PATH)) {
  try {
    baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
    const prevZero = new Set((baseline.zeroPolicyRegressions ?? []).map((r) => r.relname));
    const currZero = new Set(zero.map((r) => r.relname));
    newRegressions = [...currZero].filter((t) => !prevZero.has(t));
    resolvedRegressions = [...prevZero].filter((t) => !currZero.has(t));
  } catch (e) {
    console.warn(`baseline parse failed: ${e.message}`);
  }
}

mkdirSync(OUT, { recursive: true });

const snapshot = {
  generatedAt,
  mode: FAIL ? "ENFORCING" : "REPORT-ONLY",
  threshold: THRESHOLD,
  totalRlsTables: rows.length,
  zeroPolicyRegressions: zero,
  allowlisted: allowlist,
  diff: baseline ? { newRegressions, resolvedRegressions } : null,
  rows,
};
writeFileSync(`${OUT}/zero-policy-snapshot.json`, JSON.stringify(snapshot, null, 2) + "\n");

// CSV
const csvLines = ["relname,policy_count,rls_enabled,allowlisted,allowlist_reason"];
for (const r of rows) {
  const reason = (allowMap.get(r.relname) ?? "").replace(/"/g, '""');
  csvLines.push(`${r.relname},${r.policy_count},${r.rls_enabled},${allowMap.has(r.relname)},"${reason}"`);
}
writeFileSync(`${OUT}/zero-policy-snapshot.csv`, csvLines.join("\n") + "\n");

// Markdown
const lines = [
  `# Zero-policy snapshot`,
  `Generated: ${generatedAt}`,
  `RLS-enabled public tables: ${rows.length}`,
  `Mode: ${FAIL ? "ENFORCING" : "REPORT-ONLY"} (threshold: ${THRESHOLD})`,
  `Zero-policy regressions: **${zero.length}**`,
  ``,
];
if (baseline) {
  lines.push(
    `## Diff vs baseline (${baseline.generatedAt ?? "unknown"})`,
    ``,
    `**Newly regressed (${newRegressions.length}):**`,
    newRegressions.length
      ? newRegressions
          .map((t) => {
            const cur = rows.find((r) => r.relname === t);
            return `- \`${t}\` — policies: ${cur?.policy_count ?? "?"}`;
          })
          .join("\n")
      : "_None_ ✅",
    ``,
    `**Resolved (${resolvedRegressions.length}):**`,
    resolvedRegressions.length ? resolvedRegressions.map((t) => `- \`${t}\``).join("\n") : "_None_",
    ``,
  );
}
lines.push(
  `## Allowlisted (intentionally zero-policy)`,
  allowlisted.length
    ? allowlisted.map((r) => `- \`${r.relname}\` — ${allowMap.get(r.relname)}`).join("\n")
    : "_None_",
  ``,
  `## Current regressions (RLS on, zero policies, NOT allowlisted)`,
  zero.length ? zero.map((r) => `- \`${r.relname}\``).join("\n") : "None ✅",
  ``,
  `## Policy counts`,
  `| Table | Policies | Allowlist reason |`,
  `| --- | ---: | --- |`,
  ...rows.map((r) => `| ${r.relname} | ${r.policy_count} | ${allowMap.get(r.relname) ?? ""} |`),
);
writeFileSync(`${OUT}/zero-policy-snapshot.md`, lines.join("\n") + "\n");

console.log(`zero-policy regressions: ${zero.length} (threshold ${THRESHOLD})`);
if (baseline) console.log(`newly regressed: ${newRegressions.length}, resolved: ${resolvedRegressions.length}`);
console.log(`mode: ${FAIL ? "ENFORCING" : "REPORT-ONLY"}`);

if (FAIL && zero.length > THRESHOLD) {
  console.error(`::error::zero-policy regressions (${zero.length}) exceed threshold (${THRESHOLD})`);
  process.exit(1);
}
process.exit(0);
