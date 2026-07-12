#!/usr/bin/env node
/**
 * Policy coverage report for the RLS restoration set.
 * Reads pg_policies via the rls-policy-audit edge fn (or PG when available)
 * and writes reports/rls-restoration-coverage.md. Exits non-zero if any
 * listed table has zero policies.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";

const TABLES = [
  "orders",
  "order_items",
  "payments",
  "participant_payments",
  "payment_audit_logs",
  "payment_messages",
  "payment_message_reports",
  "payment_refund_events",
  "payment_scan_analytics",
  "discount_codes",
  "user_roles",
  "user_suspensions",
  "profiles_private",
  "dm_threads",
  "dm_messages",
  "dm_reads",
  "support_threads",
  "support_messages",
  "notification_deliveries",
  "admin_invites",
  "email_send_log",
  "email_send_state",
  "email_unsubscribe_tokens",
  "client_errors",
];

const sql = `
WITH t(name) AS (VALUES ${TABLES.map((n) => `('${n}')`).join(",")})
SELECT t.name,
  COALESCE(bool_or(p.cmd='SELECT'), false),
  COALESCE(bool_or(p.cmd='INSERT'), false),
  COALESCE(bool_or(p.cmd='UPDATE'), false),
  COALESCE(bool_or(p.cmd='DELETE'), false),
  COALESCE(bool_or(p.cmd='ALL'),   false),
  count(p.*)
FROM t
LEFT JOIN pg_policies p ON p.schemaname='public' AND p.tablename=t.name
GROUP BY t.name ORDER BY t.name;`;

const raw = execSync(`psql -t -A -F'|' -c "${sql.replace(/\n/g, " ")}"`, {
  encoding: "utf8",
});

const rows = raw
  .trim()
  .split("\n")
  .map((l) => l.split("|"));
const missing = rows.filter((r) => Number(r[6]) === 0).map((r) => r[0]);

const md = [
  "# RLS Restoration — Policy Coverage Report",
  "",
  "| Table | SELECT | INSERT | UPDATE | DELETE | FOR ALL | Total |",
  "|---|---|---|---|---|---|---|",
  ...rows.map(
    (r) =>
      `| ${r[0]} | ${r[1] === "t" ? "✓" : " "} | ${r[2] === "t" ? "✓" : " "} | ${r[3] === "t" ? "✓" : " "} | ${r[4] === "t" ? "✓" : " "} | ${r[5] === "t" ? "✓" : " "} | ${r[6]} |`,
  ),
  "",
  missing.length
    ? `❌ Regression: zero policies on: ${missing.join(", ")}`
    : "✅ All tables in the restoration set have at least one policy.",
].join("\n");

mkdirSync("reports", { recursive: true });
writeFileSync("reports/rls-restoration-coverage.md", md);
console.log(md);
if (missing.length) process.exit(1);
