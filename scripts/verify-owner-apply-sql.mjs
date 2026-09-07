// Is this SQL something the OWNER can actually run?
//
// On 2026-09-07 an owner-apply attempt died in the Supabase SQL Editor with
//
//   42501: permission denied to set parameter "request.jwt.claim.role"
//
// The migration carried a function-level `SET "request.jwt.claim.role"` clause.
// That form is DDL: PostgreSQL checks the privilege at CREATE FUNCTION time,
// and the Editor's role does not hold it. One clause aborted a whole migration.
//
// The clause was there for a real reason — pg_cron has no JWT — but the check
// belongs to a class the owner can never satisfy from a browser SQL console,
// and the same shapes appear in RLS impersonation PROBES, which is where they
// belong: the local harness, never production paste-and-run SQL.
//
// So this draws the line and keeps it drawn. It is deliberately structural and
// deliberately paranoid about its own comments: three assertions in this
// repository have already matched their own explanatory prose, so every scan
// here runs on comment-stripped SQL, and the detector is exercised against a
// known-bad and a known-good fixture before it is trusted on real files.
//
//   node scripts/verify-owner-apply-sql.mjs

import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const MIGRATIONS = new URL("../supabase/migrations/", import.meta.url);

/** Remove -- line comments and block comments so prose cannot trip a rule. */
export function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ");
}

/**
 * Statements the Supabase SQL Editor role cannot execute. Each carries the
 * error the owner would actually see, because "it failed" is not a diagnosis.
 */
const FORBIDDEN = [
  {
    id: "DDL_SET_REQUEST_JWT",
    // `SET "request.jwt.claim.role" = ...` / `SET request.jwt.claims TO ...`
    // as a FUNCTION/ROLE/DATABASE option. Anchored on SET so that a runtime
    // set_config('request.jwt...') call — which every PostgREST request makes
    // and which the owner's role CAN do — is explicitly not matched.
    pattern: /\bSET\s+"?request\.jwt\.[A-Za-z0-9_.]*"?\s*(?:=|\bTO\b)/i,
    why: '42501 permission denied to set parameter "request.jwt...". Set the claim inside the function body with set_config(..., true) and restore it, instead of as a CREATE FUNCTION option.',
  },
  {
    id: "ALTER_SYSTEM",
    pattern: /\bALTER\s+SYSTEM\b/i,
    why: "ALTER SYSTEM requires superuser; the owner's SQL Editor role is not one.",
  },
  {
    id: "SET_SESSION_AUTHORIZATION",
    pattern: /\bSET\s+SESSION\s+AUTHORIZATION\b/i,
    why: "SET SESSION AUTHORIZATION requires superuser. This is an impersonation probe — it belongs in the local harness.",
  },
  {
    id: "SESSION_REPLICATION_ROLE",
    pattern: /\bsession_replication_role\b/i,
    why: "Disabling triggers wholesale requires superuser, and would silently skip the commerce guards this release depends on.",
  },
  {
    id: "GRANT_ON_PARAMETER",
    pattern: /\bGRANT\s+SET\b|\bON\s+PARAMETER\b/i,
    why: "Granting a parameter privilege requires superuser.",
  },
  {
    id: "ALTER_ROLE_SET",
    pattern: /\bALTER\s+(?:ROLE|USER|DATABASE)\s+\S+\s+SET\b/i,
    why: "Role- and database-level SET is refused to the Editor role, and would change behaviour for every session rather than this migration.",
  },
  {
    id: "COPY_FROM_PROGRAM",
    pattern: /\bCOPY\b[\s\S]{0,200}?\bFROM\s+PROGRAM\b/i,
    why: "COPY ... FROM PROGRAM requires superuser and executes shell commands on the database host.",
  },
];

export function scanOwnerApplySql(sql) {
  const clean = stripSqlComments(sql);
  return FORBIDDEN.filter((rule) => rule.pattern.test(clean));
}

// ---------------------------------------------------------------------------
// Controls. The detector is proved on both sides before it judges a real file.
// ---------------------------------------------------------------------------

// KNOWN BAD: verbatim, the clause that returned 42501 to the owner.
const KNOWN_BAD = `CREATE OR REPLACE FUNCTION public.release_expired_reservations()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public
SET "request.jwt.claim.role" = 'service_role' AS $$ BEGIN END $$;`;

// KNOWN GOOD: the same claim raised at run time and restored — the form the
// owner's role can create, and the one PostgREST itself uses per request.
const KNOWN_GOOD = `CREATE OR REPLACE FUNCTION public.release_expired_reservations()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.role', _caller_role, true);
END $$;`;

// A COMMENT explaining the banned clause must not itself be an offence, or the
// only safe migration becomes an undocumented one.
const KNOWN_GOOD_COMMENT = `-- Not a function-level SET "request.jwt.claim.role" = 'service_role' clause:
-- that is DDL and the Editor role is refused it.
CREATE OR REPLACE FUNCTION public.f() RETURNS void LANGUAGE sql AS $$ SELECT 1 $$;`;

assert.deepEqual(scanOwnerApplySql(KNOWN_BAD).map((r) => r.id), ["DDL_SET_REQUEST_JWT"],
  "CONTROL FAILED: the detector no longer catches the clause that actually broke production apply.");
assert.deepEqual(scanOwnerApplySql(KNOWN_GOOD), [],
  "CONTROL FAILED: the runtime set_config form must remain allowed, or the sweeper cannot be fixed at all.");
assert.deepEqual(scanOwnerApplySql(KNOWN_GOOD_COMMENT), [],
  "CONTROL FAILED: a migration is being punished for documenting itself.");

// ---------------------------------------------------------------------------

const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql")).sort();
assert.ok(files.length > 0, "No migrations found — the scan proved nothing.");

const offences = [];
for (const file of files) {
  for (const rule of scanOwnerApplySql(await readFile(new URL(file, MIGRATIONS), "utf8"))) {
    offences.push({ file, rule });
  }
}

if (offences.length > 0) {
  for (const { file, rule } of offences) {
    console.error(`FAIL ${file}\n     ${rule.id}: ${rule.why}`);
  }
  console.error(`\n${offences.length} statement(s) the owner cannot execute in the Supabase SQL Editor.`);
  console.error("Production migrations carry migration DDL/DML only. Role impersonation belongs in scripts/verify-commerce-migrations.mjs.");
  process.exitCode = 1;
} else {
  console.log(`PASS ${files.length} migrations contain no statement the owner's SQL Editor role would refuse.`);
  console.log("Controls: known-bad clause caught, runtime set_config allowed, self-documenting comment not punished.");
  console.log("Scope: STATIC only. This proves nothing about whether a migration's own logic is correct.");
}
