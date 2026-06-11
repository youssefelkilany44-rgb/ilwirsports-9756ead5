#!/usr/bin/env node
/**
 * Snapshot every RLS-enabled public table and its policy count.
 * Writes JSON + Markdown to db-audit-results/ and exits 1 when any table
 * other than the documented `app_secrets` has zero policies.
 *
 * Lightweight on purpose — meant to run on every PR/push as a fast guard
 * complementing scripts/audit-db-rls-grants.mjs.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const OUT = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "db-audit-results";
const ALLOWLIST = new Set(["app_secrets"]); // service-role only, documented

if (!process.env.PGHOST && !process.env.DATABASE_URL) {
  console.error("Missing DB connection env (PGHOST/... or DATABASE_URL).");
  process.exit(2);
}

const sql = `
SELECT json_agg(row_to_json(t) ORDER BY t.relname) FROM (
  SELECT c.relname,
         COUNT(p.policyname)::int AS policy_count,
         c.relrowsecurity AS rls_enabled
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
  WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND c.relrowsecurity
  GROUP BY c.relname, c.relrowsecurity
) t;
`;
const res = spawnSync("psql", ["-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" });
if (res.status !== 0) { console.error(res.stderr || res.stdout); process.exit(2); }

const rows = JSON.parse(res.stdout.trim() || "[]");
const zero = rows.filter((r) => r.policy_count === 0 && !ALLOWLIST.has(r.relname));
const generatedAt = new Date().toISOString();

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/zero-policy-snapshot.json`, JSON.stringify({ generatedAt, totalRlsTables: rows.length, zeroPolicyRegressions: zero, allowlisted: [...ALLOWLIST], rows }, null, 2) + "\n");
writeFileSync(`${OUT}/zero-policy-snapshot.md`, [
  `# Zero-policy snapshot`,
  `Generated: ${generatedAt}`,
  `RLS-enabled public tables: ${rows.length}`,
  `Allowlisted (service-role only): ${[...ALLOWLIST].join(", ") || "—"}`,
  ``,
  `## Regressions (RLS on, zero policies, not allowlisted)`,
  zero.length ? zero.map((r) => `- ${r.relname}`).join("\n") : "None ✅",
  ``,
  `## Policy counts`,
  `| Table | Policies |`,
  `| --- | ---: |`,
  ...rows.map((r) => `| ${r.relname} | ${r.policy_count} |`),
].join("\n") + "\n");

console.log(`zero-policy regressions: ${zero.length}${zero.length ? " → " + zero.map(r => r.relname).join(", ") : ""}`);
process.exit(zero.length ? 1 : 0);
