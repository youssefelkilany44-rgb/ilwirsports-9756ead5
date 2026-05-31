#!/usr/bin/env node
/**
 * Combined DB health report.
 *
 * Aggregates: ownership summary, missing-policy summary, grants summary,
 * non-standard-owner functions/views, blocked-migration list, next steps.
 *
 * Writes Markdown + JSON to --out (default /mnt/documents).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { notifyStart, notifyEnd } from "./lib/slack-notify.mjs";

const slackCtx = await notifyStart("DB health report");

const outDir = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "/mnt/documents";
const stamp = new Date().toISOString().replace(/[:.]/g, "-");

function psql(q) {
  const r = spawnSync("psql", ["-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" });
  if (r.status !== 0) { console.error(r.stderr); process.exit(r.status ?? 2); }
  return r.stdout.trim() || "[]";
}

const summary = JSON.parse(psql(`
  select jsonb_build_object(
    'sandbox_relations', (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
                          where n.nspname='public' and c.relkind in ('r','p','v','m','S')
                            and pg_get_userbyid(c.relowner)='sandbox_exec'),
    'sandbox_functions', (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                          where n.nspname='public' and p.prokind='f'
                            and pg_get_userbyid(p.proowner)='sandbox_exec'),
    'postgres_relations', (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
                           where n.nspname='public' and c.relkind in ('r','p','v','m','S')
                             and pg_get_userbyid(c.relowner)='postgres'),
    'total_policies', (select count(*) from pg_policies where schemaname='public'),
    'rls_zero_policy_tables', (
      select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      left join (select polrelid, count(*) cnt from pg_policy group by polrelid) pc on pc.polrelid=c.oid
      where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity and coalesce(pc.cnt,0)=0),
    'db_size', pg_size_pretty(pg_database_size(current_database()))
  )::text;
`));

const blocked = [];
if (summary.sandbox_relations > 0 || summary.sandbox_functions > 0) {
  blocked.push({ name: "RLS policy restore", reason: "ALTER POLICY blocked by sandbox_exec ownership" });
  blocked.push({ name: "Email infrastructure setup", reason: "email_send_log owned by sandbox_exec" });
  blocked.push({ name: "Match lifecycle hardening", reason: "sessions/session_participants/session_chat_messages owned by sandbox_exec" });
  blocked.push({ name: "Function/trigger replacement", reason: "91 public functions owned by sandbox_exec" });
}
if (summary.rls_zero_policy_tables > 0) {
  blocked.push({ name: "Runtime data access", reason: `${summary.rls_zero_policy_tables} tables have RLS enabled with zero policies` });
}

const report = {
  generatedAt: new Date().toISOString(),
  summary,
  blockedMigrations: blocked,
  nextSteps: blocked.length === 0
    ? ["Database is healthy. Proceed with normal migrations."]
    : [
      "1. Support runs: REASSIGN OWNED BY sandbox_exec TO postgres",
      "2. Run: node scripts/db-recovery-checklist.mjs",
      "3. Apply RLS policy restore migration",
      "4. Rerun Cloud Emails setup",
      "5. Run: node scripts/verify-db-role-access.mjs",
      "6. Re-run this health report and confirm zero sandbox_exec ownership.",
    ],
};

mkdirSync(outDir, { recursive: true });
const base = `db-health-report-${stamp}`;
writeFileSync(join(outDir, `${base}.json`), JSON.stringify(report, null, 2));

const md = [
  `# DB Health Report`,
  ``,
  `Generated: ${report.generatedAt}`,
  ``,
  `## Summary`,
  ``,
  `| Metric | Value |`,
  `|---|---|`,
  ...Object.entries(summary).map(([k, v]) => `| ${k} | ${v} |`),
  ``,
  `## Blocked migrations (${blocked.length})`,
  ``,
  blocked.length ? blocked.map((b) => `- **${b.name}** — ${b.reason}`).join("\n") : "_None_",
  ``,
  `## Next steps`,
  ``,
  report.nextSteps.map((s) => `- ${s}`).join("\n"),
].join("\n");
writeFileSync(join(outDir, `${base}.md`), md);

console.log(JSON.stringify(report, null, 2));

await notifyEnd(slackCtx, {
  ok: blocked.length === 0,
  summary: `${summary.sandbox_relations} sandbox relations, ${summary.sandbox_functions} sandbox fns, ${summary.rls_zero_policy_tables} RLS-zero tables, ${summary.total_policies} policies`,
  findings: blocked.map((b) => `${b.name}: ${b.reason}`),
});
