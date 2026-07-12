#!/usr/bin/env node
/**
 * Database recovery checklist.
 *
 * Read-only. Produces a complete inventory of objects that are blocking
 * migrations or causing runtime permission errors:
 *   - public objects owned by `sandbox_exec`
 *   - tables with RLS enabled and zero policies
 *   - missing Data API grants for `authenticated` / `service_role`
 *   - ownership-sensitive migration categories that are currently blocked
 *
 * Outputs JSON, CSV, and Markdown into --out (default: /mnt/documents).
 *
 * Requires PG* env or DATABASE_URL.
 *
 * Usage:
 *   node scripts/db-recovery-checklist.mjs [--out=/mnt/documents]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const outDir = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "/mnt/documents";
const stamp = new Date().toISOString().replace(/[:.]/g, "-");

function psql(query) {
  if (!process.env.PGHOST && !process.env.DATABASE_URL) {
    console.error("Missing DB env (PGHOST or DATABASE_URL).");
    process.exit(2);
  }
  const r = spawnSync("psql", ["-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", query], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    process.exit(r.status ?? 2);
  }
  return r.stdout.trim() || "[]";
}

const ownershipSql = `
select coalesce(jsonb_agg(to_jsonb(t) order by kind, schema_name, object_name), '[]'::jsonb)::text from (
  select 'table' as kind, n.nspname as schema_name, c.relname as object_name,
         pg_get_userbyid(c.relowner) as owner
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p','v','m','S')
    and pg_get_userbyid(c.relowner) = 'sandbox_exec'
  union all
  select 'function', n.nspname, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         pg_get_userbyid(p.proowner)
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prokind='f'
    and pg_get_userbyid(p.proowner) = 'sandbox_exec'
) t;`;

const rlsSql = `
with t as (
  select c.oid, n.nspname as schema_name, c.relname as table_name,
         pg_get_userbyid(c.relowner) as owner, c.relrowsecurity as rls_enabled,
         coalesce(pc.policy_count, 0)::int as policy_count
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  left join (select polrelid, count(*) policy_count from pg_policy group by polrelid) pc on pc.polrelid=c.oid
  where n.nspname='public' and c.relkind in ('r','p')
)
select coalesce(jsonb_agg(to_jsonb(t) order by table_name), '[]'::jsonb)::text
from t where rls_enabled and policy_count = 0;`;

const grantsSql = `
with t as (
  select c.oid, n.nspname, c.relname
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p')
)
select coalesce(jsonb_agg(to_jsonb(g) order by table_name), '[]'::jsonb)::text from (
  select nspname as schema_name, relname as table_name,
    has_table_privilege('authenticated', oid, 'SELECT') auth_select,
    has_table_privilege('authenticated', oid, 'INSERT') auth_insert,
    has_table_privilege('authenticated', oid, 'UPDATE') auth_update,
    has_table_privilege('authenticated', oid, 'DELETE') auth_delete,
    has_table_privilege('service_role', oid, 'SELECT') svc_select,
    has_table_privilege('service_role', oid, 'INSERT') svc_insert,
    has_table_privilege('service_role', oid, 'UPDATE') svc_update,
    has_table_privilege('service_role', oid, 'DELETE') svc_delete
  from t
) g
where not (auth_select and auth_insert and auth_update and auth_delete
       and svc_select and svc_insert and svc_update and svc_delete);`;

const summarySql = `
select jsonb_build_object(
  'sandbox_tables', (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
                     where n.nspname='public' and c.relkind in ('r','p','v','m','S')
                       and pg_get_userbyid(c.relowner)='sandbox_exec'),
  'sandbox_functions', (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                        where n.nspname='public' and p.prokind='f'
                          and pg_get_userbyid(p.proowner)='sandbox_exec'),
  'postgres_tables', (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
                      where n.nspname='public' and c.relkind in ('r','p','v','m','S')
                        and pg_get_userbyid(c.relowner)='postgres'),
  'total_public_tables', (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
                          where n.nspname='public' and c.relkind in ('r','p')),
  'total_policies', (select count(*) from pg_policies where schemaname='public'),
  'rls_zero_policy_tables', (
    select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
    left join (select polrelid, count(*) cnt from pg_policy group by polrelid) pc on pc.polrelid=c.oid
    where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity and coalesce(pc.cnt,0)=0)
)::text;`;

const summary = JSON.parse(psql(summarySql));
const ownership = JSON.parse(psql(ownershipSql));
const rlsZero = JSON.parse(psql(rlsSql));
const grantsGaps = JSON.parse(psql(grantsSql));

const blockedCategories = [];
if (summary.sandbox_tables > 0 || summary.sandbox_functions > 0) {
  blockedCategories.push("ownership_reassignment_required");
  blockedCategories.push("email_infrastructure_setup");
  blockedCategories.push("rls_policy_restore");
  blockedCategories.push("match_lifecycle_migrations");
  blockedCategories.push("function_trigger_replacement");
}
if (summary.rls_zero_policy_tables > 0) blockedCategories.push("rls_policy_restore");

const recommendedOrder = [
  "1. REASSIGN OWNED BY sandbox_exec TO postgres (elevated/support)",
  "2. Rerun Cloud Emails setup (setup_email_infra)",
  "3. Apply RLS policy restore migration",
  "4. Apply match-lifecycle hardening migrations",
  "5. Run role read/write verification",
  "6. Generate final db-health-report",
];

const report = {
  generatedAt: new Date().toISOString(),
  summary,
  blockedCategories,
  recommendedOrder,
  ownership,
  rlsEnabledZeroPolicies: rlsZero,
  missingGrants: grantsGaps,
};

mkdirSync(outDir, { recursive: true });
const base = `db-recovery-checklist-${stamp}`;
writeFileSync(join(outDir, `${base}.json`), JSON.stringify(report, null, 2));

const csvLines = ["kind,schema,object,owner"];
for (const o of ownership)
  csvLines.push(`${o.kind},${o.schema_name},"${o.object_name}",${o.owner}`);
writeFileSync(join(outDir, `${base}-ownership.csv`), csvLines.join("\n"));

const md = [
  `# Database Recovery Checklist`,
  ``,
  `Generated: ${report.generatedAt}`,
  ``,
  `## Summary`,
  ``,
  `| Metric | Count |`,
  `|---|---|`,
  `| public tables/views owned by sandbox_exec | ${summary.sandbox_tables} |`,
  `| public functions owned by sandbox_exec | ${summary.sandbox_functions} |`,
  `| public tables owned by postgres | ${summary.postgres_tables} |`,
  `| total public tables | ${summary.total_public_tables} |`,
  `| total RLS policies | ${summary.total_policies} |`,
  `| RLS-enabled tables with ZERO policies | ${summary.rls_zero_policy_tables} |`,
  ``,
  `## Blocked migration categories`,
  ``,
  blockedCategories.length ? blockedCategories.map((c) => `- ${c}`).join("\n") : "_None_",
  ``,
  `## Recommended next migration order`,
  ``,
  recommendedOrder.map((s) => `- ${s}`).join("\n"),
  ``,
  `## Tables with RLS enabled but zero policies (${rlsZero.length})`,
  ``,
  rlsZero.length
    ? rlsZero.map((t) => `- \`${t.schema_name}.${t.table_name}\` (owner: ${t.owner})`).join("\n")
    : "_None_",
  ``,
  `## Tables missing expected grants (${grantsGaps.length})`,
  ``,
  grantsGaps.length
    ? grantsGaps
        .slice(0, 100)
        .map((g) => `- \`${g.schema_name}.${g.table_name}\``)
        .join("\n")
    : "_None_",
  ``,
  `## sandbox_exec-owned objects (${ownership.length})`,
  ``,
  `See \`${base}-ownership.csv\` for the full list. First 50:`,
  ``,
  ownership
    .slice(0, 50)
    .map((o) => `- [${o.kind}] \`${o.schema_name}.${o.object_name}\``)
    .join("\n"),
  ``,
  `## Action required`,
  ``,
  summary.sandbox_tables + summary.sandbox_functions > 0
    ? `Run \`node scripts/support-reassign-owned.mjs --execute\` (requires elevated DB role). Then rerun this checklist.`
    : `Ownership is clean. Proceed with policy restore + email setup.`,
].join("\n");
writeFileSync(join(outDir, `${base}.md`), md);

console.log(JSON.stringify({ ...summary, blockedCategories, out: outDir, base }, null, 2));
