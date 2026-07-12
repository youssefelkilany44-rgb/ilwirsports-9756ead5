#!/usr/bin/env node
/**
 * Targeted blocked-migrations report.
 *
 * Lists ONLY migrations that remain blocked, with the specific missing
 * tables/functions/policies and the exact next command to unblock each one.
 *
 * Writes JSON + MD to --out (default /mnt/documents).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const outDir = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "/mnt/documents";
const stamp = new Date().toISOString().replace(/[:.]/g, "-");

function psql(q) {
  const r = spawnSync("psql", ["-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", q], {
    encoding: "utf8",
  });
  if (r.status !== 0) {
    console.error(r.stderr);
    process.exit(r.status ?? 2);
  }
  return r.stdout.trim() || "[]";
}

// --- Inputs from the live DB ---
const sandboxRelations = JSON.parse(
  psql(`
  select coalesce(jsonb_agg(c.relname order by c.relname), '[]'::jsonb)::text
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p')
    and pg_get_userbyid(c.relowner)='sandbox_exec';
`),
);

const sandboxFunctions = JSON.parse(
  psql(`
  select coalesce(jsonb_agg(p.proname order by p.proname), '[]'::jsonb)::text
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prokind='f'
    and pg_get_userbyid(p.proowner)='sandbox_exec';
`),
);

const rlsZero = JSON.parse(
  psql(`
  select coalesce(jsonb_agg(c.relname order by c.relname), '[]'::jsonb)::text
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  left join (select polrelid, count(*) cnt from pg_policy group by polrelid) pc on pc.polrelid=c.oid
  where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity and coalesce(pc.cnt,0)=0;
`),
);

const missingGrants = JSON.parse(
  psql(`
  select coalesce(jsonb_agg(c.relname order by c.relname), '[]'::jsonb)::text
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p')
    and not (has_table_privilege('authenticated', c.oid, 'SELECT')
         and has_table_privilege('service_role', c.oid, 'SELECT'));
`),
);

const setHas = (arr, name) => arr.includes(name);

// --- Known migrations and their preconditions ---
const MIGRATIONS = [
  {
    id: "M1",
    name: "Ownership reassignment (support-only)",
    requires: { ownershipReassignment: true },
    tablesInvolved: sandboxRelations,
    functionsInvolved: sandboxFunctions,
    nextCommand: "Support runs: psql -f docs/support/reassign-sandbox-owned.sql",
    prerequisites: [],
  },
  {
    id: "M2",
    name: "Email infrastructure setup (Cloud → Emails → Rerun Setup)",
    requires: {
      tablesOwnedByPostgres: [
        "email_send_log",
        "email_send_state",
        "suppressed_emails",
        "email_unsubscribe_tokens",
      ],
    },
    tablesInvolved: [
      "email_send_log",
      "email_send_state",
      "suppressed_emails",
      "email_unsubscribe_tokens",
    ].filter((t) => setHas(sandboxRelations, t)),
    nextCommand: "After M1 completes: Cloud → Emails → Rerun Setup",
    prerequisites: ["M1"],
  },
  {
    id: "M3",
    name: "RLS policy restore (299 policies from public-schema.sql)",
    requires: { ownershipReassignment: true, rlsZeroResolved: true },
    tablesInvolved: rlsZero,
    nextCommand: "After M1 completes: psql -f /tmp/policies.sql (idempotent DROP+CREATE)",
    prerequisites: ["M1"],
  },
  {
    id: "M4",
    name: "Match lifecycle hardening (sessions/participants/chat/xp)",
    requires: {
      tablesOwnedByPostgres: [
        "sessions",
        "session_participants",
        "session_chat_messages",
        "xp_events",
      ],
      functionsOwnedByPostgres: [
        "join_session",
        "is_session_participant",
        "is_session_chat_open",
        "award_session_mvp",
      ],
    },
    tablesInvolved: [
      "sessions",
      "session_participants",
      "session_chat_messages",
      "xp_events",
    ].filter((t) => setHas(sandboxRelations, t)),
    functionsInvolved: [
      "join_session",
      "is_session_participant",
      "is_session_chat_open",
      "award_session_mvp",
    ].filter((f) => setHas(sandboxFunctions, f)),
    nextCommand: "After M1 completes: re-run match-lifecycle migration",
    prerequisites: ["M1"],
  },
  {
    id: "M5",
    name: "Data API grant top-up",
    requires: { grantsPresent: true },
    tablesInvolved: missingGrants,
    nextCommand:
      "After M1+M3: GRANT SELECT,INSERT,UPDATE,DELETE on listed tables TO authenticated; GRANT ALL TO service_role;",
    prerequisites: ["M1"],
  },
];

const stillBlocked = MIGRATIONS.filter((m) => {
  if (m.requires.ownershipReassignment && (sandboxRelations.length || sandboxFunctions.length))
    return true;
  if (m.requires.tablesOwnedByPostgres?.some((t) => setHas(sandboxRelations, t))) return true;
  if (m.requires.functionsOwnedByPostgres?.some((f) => setHas(sandboxFunctions, f))) return true;
  if (m.requires.rlsZeroResolved && rlsZero.length) return true;
  if (m.requires.grantsPresent && missingGrants.length) return true;
  return false;
});

const report = {
  generatedAt: new Date().toISOString(),
  counts: {
    sandboxRelations: sandboxRelations.length,
    sandboxFunctions: sandboxFunctions.length,
    rlsZeroPolicyTables: rlsZero.length,
    tablesMissingGrants: missingGrants.length,
  },
  blocked: stillBlocked,
};

mkdirSync(outDir, { recursive: true });
const base = `db-blocked-migrations-${stamp}`;
writeFileSync(join(outDir, `${base}.json`), JSON.stringify(report, null, 2));

const md = [
  `# Blocked Migrations (targeted)`,
  ``,
  `Generated: ${report.generatedAt}`,
  ``,
  `## Counts`,
  ``,
  Object.entries(report.counts)
    .map(([k, v]) => `- **${k}:** ${v}`)
    .join("\n"),
  ``,
  `## Still-blocked (${stillBlocked.length})`,
  ``,
  stillBlocked.length
    ? stillBlocked
        .map((m) =>
          [
            `### ${m.id} — ${m.name}`,
            `- **Prerequisites:** ${m.prerequisites.join(", ") || "_none_"}`,
            `- **Tables involved:** ${(m.tablesInvolved || []).join(", ") || "_none_"}`,
            ...(m.functionsInvolved
              ? [`- **Functions involved:** ${m.functionsInvolved.join(", ") || "_none_"}`]
              : []),
            `- **Next command:** \`${m.nextCommand}\``,
          ].join("\n"),
        )
        .join("\n\n")
    : "_None — database is unblocked._",
  ``,
  `## Execution order`,
  ``,
  stillBlocked.map((m, i) => `${i + 1}. ${m.id} — ${m.name}`).join("\n") || "_n/a_",
].join("\n");
writeFileSync(join(outDir, `${base}.md`), md);

console.log(JSON.stringify(report, null, 2));
if (stillBlocked.length) process.exit(1);
