#!/usr/bin/env node
/**
 * Support-safe ownership reassignment.
 *
 * Reassigns ownership of sandbox_exec-owned objects in the public schema
 * to postgres. Dry-run by default; requires --execute AND
 * ALLOW_OWNERSHIP_REASSIGN=1 to actually run.
 *
 * Reports before/after counts and clearly surfaces permission-denied
 * failures so support can run the SQL companion as a superuser.
 *
 * SQL companion: docs/support/reassign-sandbox-owned.sql
 */
import { spawnSync } from "node:child_process";
import { notifyStart, notifyEnd } from "./lib/slack-notify.mjs";

const args = process.argv.slice(2);
const execute = args.includes("--execute");
const guard = process.env.ALLOW_OWNERSHIP_REASSIGN === "1";

function psql(query, opts = {}) {
  if (!process.env.PGHOST && !process.env.DATABASE_URL) {
    console.error("Missing DB env (PGHOST or DATABASE_URL).");
    process.exit(2);
  }
  const r = spawnSync("psql", ["-X", "-Atq", "-c", query], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.status !== 0 && !opts.allowError) {
    console.error(r.stderr || r.stdout);
    process.exit(r.status ?? 2);
  }
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() };
}

function counts() {
  const out = psql(`
    select json_build_object(
      'sandbox_relations', (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
                            where n.nspname='public' and c.relkind in ('r','p','v','m','S')
                              and pg_get_userbyid(c.relowner)='sandbox_exec'),
      'sandbox_functions', (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                            where n.nspname='public' and p.prokind='f'
                              and pg_get_userbyid(p.proowner)='sandbox_exec'),
      'postgres_relations', (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
                             where n.nspname='public' and c.relkind in ('r','p','v','m','S')
                               and pg_get_userbyid(c.relowner)='postgres')
    )::text;
  `).out;
  return JSON.parse(out);
}

const before = counts();
console.log("Before:", JSON.stringify(before));

if (!execute) {
  console.log("\nDry-run. Would execute:");
  console.log("  REASSIGN OWNED BY sandbox_exec TO postgres;");
  console.log("\nTo execute: --execute and ALLOW_OWNERSHIP_REASSIGN=1");
  process.exit(0);
}
if (!guard) {
  console.error("Refusing to execute without ALLOW_OWNERSHIP_REASSIGN=1.");
  process.exit(2);
}

console.log("\nExecuting REASSIGN OWNED BY sandbox_exec TO postgres...");
const result = psql(`REASSIGN OWNED BY sandbox_exec TO postgres;`, { allowError: true });

if (!result.ok) {
  const msg = result.err || result.out;
  const isPermDenied = /must be (?:owner|superuser)|permission denied|42501/i.test(msg);
  console.error("\nREASSIGN failed:", msg);
  if (isPermDenied) {
    console.error("\n=== SUPPORT ACTION REQUIRED ===");
    console.error("The connected DB role lacks privileges to reassign ownership.");
    console.error("Support must run, as a superuser on the project DB:");
    console.error("  REASSIGN OWNED BY sandbox_exec TO postgres;");
    console.error("See docs/support/reassign-sandbox-owned.sql");
  }
  process.exit(1);
}

const after = counts();
console.log("\nAfter:", JSON.stringify(after));
console.log("\nReassigned relations:", before.sandbox_relations - after.sandbox_relations);
console.log("Reassigned functions:", before.sandbox_functions - after.sandbox_functions);
console.log(after.sandbox_relations + after.sandbox_functions === 0
  ? "\n✅ All sandbox_exec ownership cleared."
  : "\n⚠️  Some objects still owned by sandbox_exec. Investigate.");
