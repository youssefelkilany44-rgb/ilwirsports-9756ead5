#!/usr/bin/env node
/**
 * Audits public-schema tables for two failure modes that break the app:
 *   1. RLS enabled with zero policies.
 *   2. Missing effective Data API grants for authenticated / service_role.
 *
 * Requires managed DB env vars (PGHOST/PGUSER/PGDATABASE/etc.) or a DATABASE_URL.
 * Outputs JSON/CSV/HTML into the chosen directory and exits non-zero when
 * findings exist unless --no-fail is passed.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const args = new Set(process.argv.slice(2));
const failOnFindings = !args.has("--no-fail");
const outDir = process.argv.find((arg) => arg.startsWith("--out="))?.slice(6) ?? "db-audit-results";
const jsonName =
  process.argv.find((arg) => arg.startsWith("--json="))?.slice(7) ?? "db-rls-grants-audit.json";
const csvName =
  process.argv.find((arg) => arg.startsWith("--csv="))?.slice(6) ?? "db-rls-grants-audit.csv";
const htmlName =
  process.argv.find((arg) => arg.startsWith("--html="))?.slice(7) ?? "db-rls-grants-audit.html";

const requiredGrants = [
  ["authenticated", "SELECT"],
  ["authenticated", "INSERT"],
  ["authenticated", "UPDATE"],
  ["authenticated", "DELETE"],
  ["service_role", "SELECT"],
  ["service_role", "INSERT"],
  ["service_role", "UPDATE"],
  ["service_role", "DELETE"],
];

const sql = String.raw`
with public_tables as (
  select c.oid, n.nspname as schema_name, c.relname as table_name,
         c.relrowsecurity as rls_enabled, pg_get_userbyid(c.relowner) as owner
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r','p')
), policy_counts as (
  select polrelid as oid, count(*)::int as policy_count
  from pg_policy
  group by polrelid
), checks as (
  select
    t.schema_name,
    t.table_name,
    t.owner,
    t.rls_enabled,
    coalesce(p.policy_count, 0) as policy_count,
    has_table_privilege('authenticated', t.oid, 'SELECT') as authenticated_select,
    has_table_privilege('authenticated', t.oid, 'INSERT') as authenticated_insert,
    has_table_privilege('authenticated', t.oid, 'UPDATE') as authenticated_update,
    has_table_privilege('authenticated', t.oid, 'DELETE') as authenticated_delete,
    has_table_privilege('service_role', t.oid, 'SELECT') as service_role_select,
    has_table_privilege('service_role', t.oid, 'INSERT') as service_role_insert,
    has_table_privilege('service_role', t.oid, 'UPDATE') as service_role_update,
    has_table_privilege('service_role', t.oid, 'DELETE') as service_role_delete
  from public_tables t
  left join policy_counts p on p.oid = t.oid
), final as (
  select *,
    array_remove(array[
      case when rls_enabled and policy_count = 0 then 'RLS_ENABLED_ZERO_POLICIES' end,
      case when not authenticated_select then 'MISSING_authenticated_SELECT' end,
      case when not authenticated_insert then 'MISSING_authenticated_INSERT' end,
      case when not authenticated_update then 'MISSING_authenticated_UPDATE' end,
      case when not authenticated_delete then 'MISSING_authenticated_DELETE' end,
      case when not service_role_select then 'MISSING_service_role_SELECT' end,
      case when not service_role_insert then 'MISSING_service_role_INSERT' end,
      case when not service_role_update then 'MISSING_service_role_UPDATE' end,
      case when not service_role_delete then 'MISSING_service_role_DELETE' end
    ], null) as findings
  from checks
)
select coalesce(jsonb_agg(to_jsonb(final) order by table_name), '[]'::jsonb)::text
from final
where cardinality(findings) > 0;
`;

// Views, materialized views, and SECURITY DEFINER functions are RLS-like
// exposure surfaces — they can return or mutate data from underlying tables
// but RLS doesn't apply to the view/function itself. Missing grants or
// non-standard ownership is functionally identical to a broken RLS policy.
const viewsSql = String.raw`
with rels as (
  select c.oid, n.nspname as schema_name, c.relname as object_name,
         case c.relkind when 'v' then 'view' when 'm' then 'materialized_view' end as kind,
         pg_get_userbyid(c.relowner) as owner
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('v','m')
), checks as (
  select schema_name, object_name, kind, owner,
    has_table_privilege('authenticated', oid, 'SELECT') as authenticated_select,
    has_table_privilege('service_role', oid, 'SELECT') as service_role_select
  from rels
), final as (
  select *, array_remove(array[
    case when not authenticated_select then 'MISSING_authenticated_SELECT' end,
    case when not service_role_select  then 'MISSING_service_role_SELECT'  end,
    case when owner not in ('postgres','supabase_admin') then 'NON_STANDARD_OWNER:' || owner end
  ], null) as findings
  from checks
)
select coalesce(jsonb_agg(to_jsonb(final) order by object_name), '[]'::jsonb)::text
from final where cardinality(findings) > 0;
`;

const functionsSql = String.raw`
with fns as (
  select p.oid, n.nspname as schema_name, p.proname as function_name,
         pg_get_function_identity_arguments(p.oid) as args,
         p.prosecdef as security_definer,
         pg_get_userbyid(p.proowner) as owner
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
), checks as (
  select schema_name, function_name, args, security_definer, owner,
    has_function_privilege('authenticated', oid, 'EXECUTE') as authenticated_execute,
    has_function_privilege('service_role', oid, 'EXECUTE') as service_role_execute
  from fns
), final as (
  select *, array_remove(array[
    case when security_definer and not authenticated_execute then 'MISSING_authenticated_EXECUTE' end,
    case when not service_role_execute then 'MISSING_service_role_EXECUTE' end,
    case when owner not in ('postgres','supabase_admin') then 'NON_STANDARD_OWNER:' || owner end
  ], null) as findings
  from checks
)
select coalesce(jsonb_agg(to_jsonb(final) order by function_name), '[]'::jsonb)::text
from final where cardinality(findings) > 0;
`;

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

function csvEscape(value) {
  const s = Array.isArray(value) ? value.join(";") : String(value ?? "");
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function htmlEscape(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const generatedAt = new Date().toISOString();
const tables = JSON.parse(runPsql(sql));
const views = JSON.parse(runPsql(viewsSql));
const functions = JSON.parse(runPsql(functionsSql));
const zeroPolicy = tables.filter((t) => t.findings?.includes("RLS_ENABLED_ZERO_POLICIES"));
const missingGrants = tables.filter((t) => t.findings?.some((f) => f.startsWith("MISSING_")));
const totalFindings = tables.length + views.length + functions.length;
const summary = {
  generatedAt,
  totalFindings,
  rlsEnabledZeroPolicies: zeroPolicy.length,
  missingExpectedGrants: missingGrants.length,
  viewsWithFindings: views.length,
  functionsWithFindings: functions.length,
  requiredGrants,
  tables,
  views,
  functions,
};

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, jsonName), `${JSON.stringify(summary, null, 2)}\n`);

const csvFields = [
  "schema_name",
  "table_name",
  "owner",
  "rls_enabled",
  "policy_count",
  "findings",
  "authenticated_select",
  "authenticated_insert",
  "authenticated_update",
  "authenticated_delete",
  "service_role_select",
  "service_role_insert",
  "service_role_update",
  "service_role_delete",
];
writeFileSync(
  join(outDir, csvName),
  `${csvFields.join(",")}\n${tables.map((row) => csvFields.map((f) => csvEscape(row[f])).join(",")).join("\n")}\n`,
);

const rows = tables
  .map(
    (t) => `<tr>
<td><code>${htmlEscape(t.schema_name)}.${htmlEscape(t.table_name)}</code></td>
<td>${htmlEscape(t.owner)}</td>
<td>${htmlEscape(t.rls_enabled)}</td>
<td>${htmlEscape(t.policy_count)}</td>
<td><code>${htmlEscape((t.findings ?? []).join(", "))}</code></td>
</tr>`,
  )
  .join("\n");
const viewRows = views
  .map(
    (v) => `<tr>
<td><code>${htmlEscape(v.schema_name)}.${htmlEscape(v.object_name)}</code></td>
<td>${htmlEscape(v.kind)}</td>
<td>${htmlEscape(v.owner)}</td>
<td><code>${htmlEscape((v.findings ?? []).join(", "))}</code></td>
</tr>`,
  )
  .join("\n");
const fnRows = functions
  .map(
    (f) => `<tr>
<td><code>${htmlEscape(f.schema_name)}.${htmlEscape(f.function_name)}(${htmlEscape(f.args)})</code></td>
<td>${htmlEscape(f.security_definer ? "DEFINER" : "INVOKER")}</td>
<td>${htmlEscape(f.owner)}</td>
<td><code>${htmlEscape((f.findings ?? []).join(", "))}</code></td>
</tr>`,
  )
  .join("\n");
writeFileSync(
  join(outDir, htmlName),
  `<!doctype html>
<html><head><meta charset="utf-8"><title>Database RLS & Grants Audit</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;margin:32px;color:#172033;background:#f7f8fb}h1,h2{margin-bottom:0}.summary{display:flex;gap:12px;flex-wrap:wrap;margin:24px 0}.card{background:white;border:1px solid #dfe3ea;border-radius:8px;padding:16px 20px;min-width:180px}.n{font-size:32px;font-weight:800}table{border-collapse:collapse;width:100%;background:white;border:1px solid #dfe3ea;margin-bottom:24px}th,td{text-align:left;border-bottom:1px solid #e8ebf0;padding:10px;vertical-align:top}th{background:#eef2f7}code{white-space:normal;color:#8a1f11}.ok{color:#176b39}.bad{color:#8a1f11}
</style></head><body>
<h1>Database RLS & Data API Grants Audit</h1>
<p>Generated ${htmlEscape(generatedAt)}</p>
<div class="summary">
  <div class="card"><div class="n ${tables.length ? "bad" : "ok"}">${tables.length}</div><div>tables with findings</div></div>
  <div class="card"><div class="n ${zeroPolicy.length ? "bad" : "ok"}">${zeroPolicy.length}</div><div>RLS enabled, zero policies</div></div>
  <div class="card"><div class="n ${missingGrants.length ? "bad" : "ok"}">${missingGrants.length}</div><div>tables missing grants</div></div>
  <div class="card"><div class="n ${views.length ? "bad" : "ok"}">${views.length}</div><div>views / matviews with findings</div></div>
  <div class="card"><div class="n ${functions.length ? "bad" : "ok"}">${functions.length}</div><div>functions with findings</div></div>
</div>
<h2>Tables</h2>
${tables.length ? `<table><thead><tr><th>Table</th><th>Owner</th><th>RLS</th><th>Policies</th><th>Findings</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="ok">No findings.</p>'}
<h2>Views & Materialized Views</h2>
${views.length ? `<table><thead><tr><th>Object</th><th>Kind</th><th>Owner</th><th>Findings</th></tr></thead><tbody>${viewRows}</tbody></table>` : '<p class="ok">No findings.</p>'}
<h2>Functions</h2>
${functions.length ? `<table><thead><tr><th>Function</th><th>Security</th><th>Owner</th><th>Findings</th></tr></thead><tbody>${fnRows}</tbody></table>` : '<p class="ok">No findings.</p>'}
</body></html>\n`,
);

console.log(
  `Database RLS/grants audit: ${tables.length} table(s), ${views.length} view(s)/matview(s), ${functions.length} function(s) with findings.`,
);
console.log(`  - zero-policy tables: ${zeroPolicy.length}`);
console.log(`  - tables missing grants: ${missingGrants.length}`);
console.log(`Reports written to ${outDir}/`);

if (process.env.GITHUB_ACTIONS === "true") {
  for (const t of tables) {
    console.log(
      `::error file=${join(outDir, htmlName)},line=1::table ${t.schema_name}.${t.table_name}: ${(t.findings ?? []).join(", ")}`,
    );
  }
  for (const v of views) {
    console.log(
      `::error file=${join(outDir, htmlName)},line=1::${v.kind} ${v.schema_name}.${v.object_name}: ${(v.findings ?? []).join(", ")}`,
    );
  }
  for (const f of functions) {
    console.log(
      `::error file=${join(outDir, htmlName)},line=1::function ${f.schema_name}.${f.function_name}(${f.args}): ${(f.findings ?? []).join(", ")}`,
    );
  }
}

if (failOnFindings && totalFindings > 0) process.exit(1);
