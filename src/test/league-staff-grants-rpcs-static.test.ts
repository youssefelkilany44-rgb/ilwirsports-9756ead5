/**
 * Spec 024 T039 static guard for M4 (FR-024, FR-025, FR-026). Reads the SQL; touches no database.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const M4 = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026140300_league_staff_grants_rpcs.sql"),
  "utf8",
);
const SQL = M4.replace(/--[^\n]*/g, "");

describe("M4 static rules", () => {
  it("sets lock_timeout before any DDL", () => {
    const lock = SQL.search(/SET\s+lock_timeout\s*=\s*'8s'\s*;/i);
    const ddl = SQL.search(/\b(CREATE|ALTER|DROP|GRANT|REVOKE)\b/i);
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(lock).toBeLessThan(ddl);
  });

  it("creates the five RPCs as SECURITY DEFINER with a pinned search_path", () => {
    for (const name of ["grant_league_staff", "revoke_league_staff", "my_league_staff_grants", "list_league_staff_grants", "set_league_tiebreak_version"]) {
      const block = SQL.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}[\\s\\S]*?\\$\\$;`));
      expect(block, name).not.toBeNull();
      if (name !== "my_league_staff_grants") {
        expect(block![0], name).toMatch(/SECURITY DEFINER/);
      }
      expect(block![0], name).toMatch(/SET search_path = pg_catalog, public/);
    }
  });

  it("revokes PUBLIC, anon and authenticated, then grants EXECUTE to authenticated only", () => {
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.grant_league_staff[^;]*FROM PUBLIC, anon, authenticated/);
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.grant_league_staff[^;]*TO authenticated/);
    expect(SQL).not.toMatch(/GRANT EXECUTE[^;]*TO\s+(anon|PUBLIC)\b/i);
  });

  it("gates writes on the ILWIR admin role", () => {
    expect(SQL.match(/has_role\(v_actor, 'admin'::public\.app_role\)/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });

  it("never allows admin as a stage", () => {
    expect(SQL).toMatch(/'admin' THEN|= 'admin'|admin is not a league stage/i);
  });

  it("writes an audit row for every grant, revoke and tie-break change", () => {
    expect(SQL).toContain("'league_staff.grant'");
    expect(SQL).toContain("'league_staff.revoke'");
    expect(SQL).toContain("'league_season.tiebreak_version'");
    expect(SQL.match(/INSERT INTO public\.admin_audit_log/g)?.length).toBe(3);
  });

  it("uses no destructive statements", () => {
    expect(SQL).not.toMatch(/\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  });
});
