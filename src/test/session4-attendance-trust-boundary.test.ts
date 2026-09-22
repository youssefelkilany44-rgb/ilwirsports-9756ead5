/**
 * SESSION 4 — TRUST BOUNDARY REGRESSIONS.
 *
 * These pin the two live findings from reports/session4/LIVE_FINDINGS.md so
 * they cannot silently regress:
 *
 *  F-01  sessions.qr_token must not be client-readable. It is the possession
 *        factor for QR attendance, so a readable token collapses the whole
 *        "prove you were scanned" requirement into a SELECT.
 *
 *  F-02  session_participants.attended_at is the canonical VERIFIED stamp.
 *        Exactly one authorized, token-checked writer may set it; a host's raw
 *        PATCH must not be able to mint it.
 *
 * These are source-level guards. The live counterpart is
 * scripts/session4-negative-tests.mjs, which asserts the same invariants
 * against the real database with real accounts.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const MIGRATIONS_DIR = "supabase/migrations";

function migration(name: string): string {
  return read(`${MIGRATIONS_DIR}/${name}`);
}

/** All migration filenames, sorted the way Postgres applies them. */
function allMigrations(): string[] {
  return readdirSync(resolve(process.cwd(), MIGRATIONS_DIR))
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

describe("S4-A · qr_token is not client-readable (F-01)", () => {
  it("a table-wide sessions GRANT is revoked, not merely followed by a column REVOKE", () => {
    const files = allMigrations();

    // PostgreSQL evaluates table and column privileges as INDEPENDENT ACL
    // entries (docs 5.8). A column REVOKE does NOT subtract qr_token from an
    // existing table-level GRANT, so the only safe repair is to revoke the
    // TABLE grant itself. Find the last table-wide grant, then require a later
    // `REVOKE SELECT ON public.sessions` (no column list) for client roles.
    const lastTableGrant = [...files]
      .reverse()
      .find((f) => {
        const src = migration(f);
        return /GRANT\s+SELECT\s+ON\s+public\.sessions\s+TO\s+[^;]*\b(anon|authenticated)\b/i.test(src);
      });

    const tableRevokeFiles = files.filter((f) =>
      /REVOKE\s+SELECT\s+ON\s+public\.sessions\s+FROM[^;]*\b(anon|authenticated)\b/i.test(migration(f)),
    );

    expect(tableRevokeFiles.length).toBeGreaterThan(0);
    if (lastTableGrant) {
      const laterRevoke = tableRevokeFiles.some((f) => f >= lastTableGrant);
      expect(
        laterRevoke,
        `sessions has a table-wide GRANT (${lastTableGrant}) with no later TABLE REVOKE — ` +
          `a column-level qr_token REVOKE cannot subtract from it, so any authenticated ` +
          `user can read the check-in token (see LIVE_FINDINGS.md F-01, Astra P1)`,
      ).toBe(true);
    }
  });

  it("the token is only reachable through the authorization-checked accessor", () => {
    const src = migration("20260914200000_sessions_qr_token_column_revoke.sql");
    expect(src).toMatch(/REVOKE\s+SELECT\s*\(\s*qr_token\s*\)/i);
    expect(src).toMatch(/get_session_qr_token/);
    // The accessor must actually check authority, not just return the column.
    expect(src).toMatch(/is_session_host/);
    expect(src).toMatch(/not_authorized|not_authenticated/);
  });
});

describe("S4-B · attended_at is a server-authorized stamp (F-02)", () => {
  const BOUNDARY = "20260914210000_attended_at_server_stamp_boundary.sql";

  it("the boundary migration defines exactly the authorized writers", () => {
    const src = migration(BOUNDARY);
    expect(src).toMatch(/FUNCTION\s+public\.stamp_verified_attendance\s*\(/);
    expect(src).toMatch(/FUNCTION\s+public\.stamp_verified_attendance_by_host\s*\(/);
  });

  it("every writer verifies QR possession (the token), not just role", () => {
    const src = migration(BOUNDARY);
    // Both stampers must match the session's qr_token.
    const tokenChecks = src.match(/qr_token\s*=\s*_token/g) ?? [];
    expect(tokenChecks.length).toBeGreaterThanOrEqual(2);
  });

  it("the guard rejects attended_at writes unless a stamper authorized them", () => {
    const src = migration(BOUNDARY);
    // The invariant must be expressed as a rejection tied to the flag.
    expect(src).toMatch(/NEW\.attended_at\s+IS\s+DISTINCT\s+FROM\s+OLD\.attended_at/i);
    expect(src).toMatch(/ilwir\.attendance_stamp_authorized/);
    expect(src).toMatch(/attended_at_is_server_authorized/);
  });

  it("hosts keep emergency recovery — the guard still allows a status-only flip", () => {
    const src = migration(BOUNDARY);
    // Host/admin early-return must survive the added check.
    expect(src).toMatch(/is_session_host\(OLD\.session_id,\s*actor\)/);
    expect(src).toMatch(/RETURN NEW;/);
  });

  it("the stamp flag is transaction-local, so PostgREST callers cannot set it", () => {
    const src = migration(BOUNDARY);
    const setConfigCalls = src.match(/set_config\('ilwir\.attendance_stamp_authorized',\s*'on',\s*true\)/g) ?? [];
    // One 'on' per authorized writer.
    expect(setConfigCalls.length).toBeGreaterThanOrEqual(3);
    // is_local must be true everywhere — otherwise the flag leaks across requests.
    expect(src).not.toMatch(/set_config\('ilwir\.attendance_stamp_authorized',\s*'on',\s*false\)/);
  });

  it("the existing atomic self-check-in path is re-declared with the flag", () => {
    const src = migration(BOUNDARY);
    expect(src).toMatch(/FUNCTION\s+public\.checkin_with_qr_self\s*\(/);
    expect(src).toMatch(/source',\s*'self_qr'|'self_qr'/);
  });

  it("lets a later QR check upgrade host-attested attendance", () => {
    const src = migration(BOUNDARY);
    // A host override has status=attended but attended_at=NULL. The self QR
    // path must only no-op once the trusted stamp already exists.
    expect(src).toMatch(
      /v_participant\.status\s*=\s*'attended'::public\.participant_status[\s\S]*?v_participant\.attended_at\s+IS\s+NOT\s+NULL/,
    );
    expect(src).toMatch(
      /v_participant\.status\s+NOT\s+IN\s*\([\s\S]*?'joined'::public\.participant_status[\s\S]*?'attended'::public\.participant_status/,
    );
  });
});

describe("S4-C · reader and writer halves agree on provenance", () => {
  it("the QR-backed scan writer uses the authorized RPC, not a raw UPDATE", () => {
    const src = read("src/lib/attendance.functions.ts");
    // Must call the challenge-consume RPC (migration 20260918 supersedes the
    // token-only stamp path: possession must be participant-presented, not
    // host-supplied)…
    expect(src).toMatch(/consume_attendance_challenge/);
    // …and must NOT set attended_at through a direct table update.
    const directStamps =
      src.match(/from\("session_participants"\)[\s\S]{0,200}?\.update\(\{[^}]*attended_at/g) ?? [];
    expect(
      directStamps.length,
      "attendance.functions.ts still writes attended_at via a direct UPDATE — " +
        "that bypasses the challenge-checked boundary",
    ).toBe(0);
  });

  it("the host override / reconcile paths still never stamp attended_at", () => {
    const src = read("src/lib/host-ops.functions.ts");
    // Those two functions must only ever move `status`.
    for (const name of ["markParticipantAttended", "reconcileAttendance"]) {
      const start = src.indexOf(`export const ${name}`);
      expect(start, `${name} not found`).toBeGreaterThan(-1);
      const next = src.indexOf("\nexport const ", start + 1);
      const body = src.slice(start, next === -1 ? src.length : next);
      expect(body, `${name} must not write attended_at`).not.toMatch(/attended_at\s*:/);
    }
  });
});
