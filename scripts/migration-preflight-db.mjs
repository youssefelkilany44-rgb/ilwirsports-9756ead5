#!/usr/bin/env node
/**
 * Migration preflight check.
 *
 * Fails fast before running ownership-sensitive migrations (policy restore,
 * email infra rerun, match-lifecycle). Exits non-zero on findings unless
 * --no-fail is passed.
 *
 * Usage:
 *   node scripts/migration-preflight-db.mjs [--tables=achievements,email_send_log] [--strict] [--no-fail]
 */
import { spawnSync } from "node:child_process";
import { notifyStart, notifyEnd } from "./lib/slack-notify.mjs";

const args = process.argv.slice(2);
const tablesArg = args.find((a) => a.startsWith("--tables="))?.slice(9);
const targets = tablesArg
  ? tablesArg
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  : null;
const strict = args.includes("--strict");
const failOnFindings = !args.includes("--no-fail");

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

const filter = targets
  ? `and c.relname in (${targets.map((t) => `'${t.replace(/'/g, "''")}'`).join(",")})`
  : "";

const ownership = JSON.parse(
  psql(`
  select coalesce(jsonb_agg(jsonb_build_object('table', c.relname, 'owner', pg_get_userbyid(c.relowner))), '[]'::jsonb)::text
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p')
    and pg_get_userbyid(c.relowner) <> 'postgres'
    ${filter};
`),
);

const rls = JSON.parse(
  psql(`
  select coalesce(jsonb_agg(jsonb_build_object('table', c.relname, 'policies', coalesce(pc.cnt,0))), '[]'::jsonb)::text
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  left join (select polrelid, count(*) cnt from pg_policy group by polrelid) pc on pc.polrelid=c.oid
  where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity and coalesce(pc.cnt,0)=0
  ${filter};
`),
);

const grants = JSON.parse(
  psql(`
  select coalesce(jsonb_agg(jsonb_build_object(
    'table', c.relname,
    'auth_select', has_table_privilege('authenticated', c.oid, 'SELECT'),
    'svc_select', has_table_privilege('service_role', c.oid, 'SELECT')
  )), '[]'::jsonb)::text
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p')
    and not (has_table_privilege('authenticated', c.oid, 'SELECT')
         and has_table_privilege('service_role', c.oid, 'SELECT'))
  ${filter};
`),
);

const findings = {
  ownershipBlocks: ownership,
  rlsZeroPolicies: rls,
  missingGrants: grants,
};
const blocking = ownership.length + (strict ? rls.length + grants.length : 0);
const ok = blocking === 0;

console.log(JSON.stringify({ ok, ...findings, strict }, null, 2));

const slackCtx = await notifyStart("Migration preflight", {
  note: strict ? "strict mode" : "default mode",
});
const top = [
  ...ownership.slice(0, 3).map((o) => `owner≠postgres: ${o.table} (${o.owner})`),
  ...rls.slice(0, 3).map((r) => `RLS+0 policies: ${r.table}`),
  ...grants.slice(0, 3).map((g) => `missing grants: ${g.table}`),
];
await notifyEnd(slackCtx, {
  ok,
  summary: `${ownership.length} ownership / ${rls.length} RLS-zero / ${grants.length} grant gaps`,
  findings: top,
});

if (!ok) {
  console.error(
    `\nPreflight FAILED: ${ownership.length} ownership block(s), ${rls.length} RLS-zero, ${grants.length} grant gap(s).`,
  );
  console.error(
    `Run: node scripts/support-reassign-owned.mjs --execute  (requires elevated DB role)`,
  );
  if (failOnFindings) process.exit(1);
}
