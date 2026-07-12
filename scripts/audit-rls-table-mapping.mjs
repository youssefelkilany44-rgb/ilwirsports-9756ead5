#!/usr/bin/env node
/**
 * Builds an RLS ownership/mapping report for tables listed in rls_enabled.txt.
 *
 * Outputs JSON + Markdown and exits non-zero when any listed table has RLS
 * enabled but zero policies unless --no-fail is supplied.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const args = new Set(process.argv.slice(2));
const outDir = process.argv.find((arg) => arg.startsWith("--out="))?.slice(6) ?? "db-audit-results";
const failOnZeroPolicies = !args.has("--no-fail");
const tableListPath =
  process.argv.find((arg) => arg.startsWith("--tables-file="))?.slice(14) ?? "rls_enabled.txt";

const tables = readFileSync(tableListPath, "utf8")
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean);

function quoteLiteral(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

function runPsql(query) {
  if (!process.env.PGHOST && !process.env.DATABASE_URL) {
    console.error("Missing database connection env. Set PGHOST/PGUSER/PGDATABASE or DATABASE_URL.");
    process.exit(2);
  }
  const result = spawnSync("psql", ["-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", query], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout);
    process.exit(result.status ?? 2);
  }
  return result.stdout.trim() || "[]";
}

const tableArray = `ARRAY[${tables.map(quoteLiteral).join(",")}]::text[]`;
const sql = String.raw`
with requested(table_name, ordinal) as (
  select * from unnest(${tableArray}) with ordinality
), cols as (
  select table_name,
         array_agg(column_name order by ordinal_position) as columns,
         array_agg(column_name order by ordinal_position) filter (
           where column_name ~ '(user|profile|owner|author|sender|recipient|participant|host|invited|invitee|created_by|updated_by|member|club|session|thread|message|venue|order|cart|payment|email|token|secret|admin|staff|device|fcm|subscription|actor|target|payer|buyer|customer)_?id$'
              or column_name in ('id','email','token','secret','session_id','thread_id','club_id','venue_id')
         ) as key_columns
  from information_schema.columns
  where table_schema = 'public'
  group by table_name
), policies as (
  select tablename as table_name,
         count(*)::int as policy_count,
         jsonb_agg(jsonb_build_object(
           'name', policyname,
           'command', cmd,
           'roles', roles,
           'using', qual,
           'with_check', with_check
         ) order by policyname) as policies
  from pg_policies
  where schemaname = 'public'
  group by tablename
), rels as (
  select c.relname as table_name,
         c.relrowsecurity as rls_enabled,
         pg_get_userbyid(c.relowner) as owner
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r','p')
)
select coalesce(jsonb_agg(jsonb_build_object(
  'table', r.table_name,
  'exists', rels.table_name is not null,
  'owner', rels.owner,
  'rls_enabled', coalesce(rels.rls_enabled, false),
  'policy_count', coalesce(policies.policy_count, 0),
  'key_columns', coalesce(cols.key_columns, array[]::text[]),
  'all_columns', coalesce(cols.columns, array[]::text[]),
  'client_vs_server', case
    when r.table_name ~ '^(admin_|auth_event_log|feature_flag_history|store_audit_log|app_secrets|suppressed_emails|user_suspensions)$' then 'admin/security scoped; never broad client-owned writes'
    when r.table_name ~ '(audit_log|scan_audit|payment_refund|email_send|notification_deliveries|storage_cleanup|verification_events)' then 'SECURITY DEFINER / trusted server write path only'
    when exists (select 1 from unnest(coalesce(cols.columns, array[]::text[])) c where c in ('user_id','owner_id','profile_id')) then 'client-owned user row; scope writes to authenticated owner column'
    when exists (select 1 from unnest(coalesce(cols.columns, array[]::text[])) c where c in ('sender_id','recipient_id','created_by','author_id')) then 'client-owned actor row; scope writes to actor/participant checks'
    when exists (select 1 from unnest(coalesce(cols.columns, array[]::text[])) c where c in ('session_id','thread_id','club_id')) then 'relationship-scoped; use participant/host/member helper policies'
    else 'public catalog or server-scoped; review per feature before adding writes'
  end,
  'policies', coalesce(policies.policies, '[]'::jsonb)
) order by r.ordinal), '[]'::jsonb)::text
from requested r
left join rels on rels.table_name = r.table_name
left join cols on cols.table_name = r.table_name
left join policies on policies.table_name = r.table_name;
`;

const rows = JSON.parse(runPsql(sql));
const zeroPolicy = rows.filter((row) => row.rls_enabled && row.policy_count === 0);
const generatedAt = new Date().toISOString();
const summary = {
  generatedAt,
  source: tableListPath,
  tableCount: rows.length,
  rlsEnabledZeroPolicyCount: zeroPolicy.length,
  rlsEnabledZeroPolicyTables: zeroPolicy.map((row) => row.table),
  tables: rows,
};

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "rls-table-mapping.json"), `${JSON.stringify(summary, null, 2)}\n`);

const md = [
  "# RLS table mapping report",
  "",
  `Generated: ${generatedAt}`,
  `Tables checked: ${rows.length}`,
  `RLS-enabled tables with zero policies: ${zeroPolicy.length}`,
  "",
  "## Zero-policy tables",
  "",
  zeroPolicy.length ? zeroPolicy.map((row) => `- ${row.table}`).join("\n") : "None.",
  "",
  "## Column mapping",
  "",
  "| Table | Policies | Key columns | Client/server write model |",
  "| --- | ---: | --- | --- |",
  ...rows.map(
    (row) =>
      `| ${row.table} | ${row.policy_count} | ${(row.key_columns ?? []).join(", ") || "—"} | ${row.client_vs_server} |`,
  ),
  "",
].join("\n");
writeFileSync(join(outDir, "rls-table-mapping.md"), md);

console.log(
  JSON.stringify({ generatedAt, zeroPolicyTables: summary.rlsEnabledZeroPolicyTables }, null, 2),
);
if (failOnZeroPolicies && zeroPolicy.length) process.exit(1);
