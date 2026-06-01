#!/usr/bin/env node
/**
 * Read-only diff between docs/db-dump/public_schema_and_data.sql and the
 * live database. Identifies tables, enums, functions, and policies that
 * are present in the dump but missing in the live DB (and vice versa).
 *
 * Output: /mnt/documents/db-dump-diff-<stamp>.{json,md}
 *
 * Does NOT apply any DDL. Safe to run while sandbox_exec ownership is
 * still blocking migrations.
 *
 * Usage:
 *   node scripts/db-dump-diff.mjs [--dump=docs/db-dump/public_schema_and_data.sql]
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";

const args = process.argv.slice(2);
const dumpPath =
  args.find((a) => a.startsWith("--dump="))?.slice(7) ??
  "docs/db-dump/public_schema_and_data.sql";

function psql(query) {
  if (!process.env.PGHOST && !process.env.DATABASE_URL) {
    console.error("Missing DB env (PGHOST or DATABASE_URL).");
    process.exit(2);
  }
  const r = spawnSync(
    "psql",
    ["-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", query],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    process.exit(r.status ?? 2);
  }
  return r.stdout.trim() || "[]";
}

console.error(`Reading dump: ${dumpPath}`);
const sql = readFileSync(dumpPath, "utf8");

// --- Parse dump (regex-based; pg_dump output is regular enough) ---
const reTable = /^CREATE TABLE (?:IF NOT EXISTS )?public\.(\w+)\s*\(/gm;
const reType = /^CREATE TYPE public\.(\w+) AS\b/gm;
const reFunc = /^CREATE (?:OR REPLACE )?FUNCTION public\.(\w+)\s*\(/gm;
const rePolicy = /^CREATE POLICY "?([^"\s]+)"? ON public\.(\w+)/gm;

const dump = {
  tables: new Set([...sql.matchAll(reTable)].map((m) => m[1])),
  types: new Set([...sql.matchAll(reType)].map((m) => m[1])),
  functions: new Set([...sql.matchAll(reFunc)].map((m) => m[1])),
  policies: new Set(
    [...sql.matchAll(rePolicy)].map((m) => `${m[2]}:${m[1]}`),
  ),
};

console.error(
  `Dump: ${dump.tables.size} tables, ${dump.types.size} types, ${dump.functions.size} functions, ${dump.policies.size} policies`,
);

// --- Live introspection ---
const liveTables = new Set(
  JSON.parse(
    psql(`
    select coalesce(jsonb_agg(c.relname order by c.relname), '[]'::jsonb)::text
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p');
  `),
  ),
);
const liveTypes = new Set(
  JSON.parse(
    psql(`
    select coalesce(jsonb_agg(t.typname order by t.typname), '[]'::jsonb)::text
    from pg_type t join pg_namespace n on n.oid=t.typnamespace
    where n.nspname='public' and t.typtype in ('e','c','d');
  `),
  ),
);
const liveFunctions = new Set(
  JSON.parse(
    psql(`
    select coalesce(jsonb_agg(distinct p.proname order by p.proname), '[]'::jsonb)::text
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prokind='f';
  `),
  ),
);
const livePolicies = new Set(
  JSON.parse(
    psql(`
    select coalesce(jsonb_agg(c.relname || ':' || p.polname order by c.relname, p.polname), '[]'::jsonb)::text
    from pg_policy p join pg_class c on c.oid=p.polrelid
    join pg_namespace n on n.oid=c.relnamespace where n.nspname='public';
  `),
  ),
);

const sandboxOwned = new Set(
  JSON.parse(
    psql(`
    select coalesce(jsonb_agg(c.relname order by c.relname), '[]'::jsonb)::text
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p')
      and pg_get_userbyid(c.relowner) = 'sandbox_exec';
  `),
  ),
);

const diff = (a, b) => [...a].filter((x) => !b.has(x)).sort();

const report = {
  generatedAt: new Date().toISOString(),
  dumpPath,
  counts: {
    dump: {
      tables: dump.tables.size,
      types: dump.types.size,
      functions: dump.functions.size,
      policies: dump.policies.size,
    },
    live: {
      tables: liveTables.size,
      types: liveTypes.size,
      functions: liveFunctions.size,
      policies: livePolicies.size,
      sandboxOwned: sandboxOwned.size,
    },
  },
  missingInLive: {
    tables: diff(dump.tables, liveTables),
    types: diff(dump.types, liveTypes),
    functions: diff(dump.functions, liveFunctions),
    policies: diff(dump.policies, livePolicies),
  },
  extraInLive: {
    tables: diff(liveTables, dump.tables),
    types: diff(liveTypes, dump.types),
    functions: diff(liveFunctions, dump.functions),
    policies: diff(livePolicies, dump.policies),
  },
  ownershipBlocked: {
    sandboxOwnedTables: [...sandboxOwned].sort(),
    blocksApplyOfDumpItems: [...dump.tables].filter((t) =>
      sandboxOwned.has(t),
    ).sort(),
  },
};

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = "/mnt/documents";
mkdirSync(outDir, { recursive: true });
const jsonPath = `${outDir}/db-dump-diff-${stamp}.json`;
const mdPath = `${outDir}/db-dump-diff-${stamp}.md`;
writeFileSync(jsonPath, JSON.stringify(report, null, 2));

const md = [
  `# DB dump diff — ${report.generatedAt}`,
  ``,
  `Dump: \`${dumpPath}\``,
  ``,
  `## Counts`,
  `| | dump | live |`,
  `|---|---:|---:|`,
  `| tables | ${report.counts.dump.tables} | ${report.counts.live.tables} |`,
  `| types | ${report.counts.dump.types} | ${report.counts.live.types} |`,
  `| functions | ${report.counts.dump.functions} | ${report.counts.live.functions} |`,
  `| policies | ${report.counts.dump.policies} | ${report.counts.live.policies} |`,
  ``,
  `**sandbox_exec-owned tables in live:** ${report.counts.live.sandboxOwned}`,
  ``,
  `## Missing in live (present in dump)`,
  `### Tables (${report.missingInLive.tables.length})`,
  report.missingInLive.tables.map((t) => `- ${t}`).join("\n") || "_none_",
  ``,
  `### Types (${report.missingInLive.types.length})`,
  report.missingInLive.types.map((t) => `- ${t}`).join("\n") || "_none_",
  ``,
  `### Functions (${report.missingInLive.functions.length})`,
  report.missingInLive.functions.map((t) => `- ${t}`).join("\n") || "_none_",
  ``,
  `### Policies (${report.missingInLive.policies.length})`,
  report.missingInLive.policies.map((t) => `- ${t}`).join("\n") || "_none_",
  ``,
  `## Extra in live (not in dump)`,
  `- tables: ${report.extraInLive.tables.length}`,
  `- types: ${report.extraInLive.types.length}`,
  `- functions: ${report.extraInLive.functions.length}`,
  `- policies: ${report.extraInLive.policies.length}`,
  ``,
  `## Ownership-blocked apply targets`,
  `Tables present in BOTH dump and live but owned by sandbox_exec — any`,
  `ALTER/CREATE OR REPLACE against these will fail with SQLSTATE 42501`,
  `until support runs \`REASSIGN OWNED BY sandbox_exec TO postgres\`.`,
  ``,
  report.ownershipBlocked.blocksApplyOfDumpItems
    .map((t) => `- ${t}`)
    .join("\n") || "_none_",
  ``,
].join("\n");
writeFileSync(mdPath, md);

console.log(JSON.stringify({ ok: true, jsonPath, mdPath, summary: report.counts }, null, 2));
