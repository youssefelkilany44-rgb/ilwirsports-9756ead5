/**
 * Spec 024 T029 (M2, FR-021, FR-026, SC-006): static assertions on the staff sheet decision migration.
 * The behaviour is proven in PGlite (league-staff-sheet-decision.pglite.test.ts). This file pins the
 * shape every league migration must keep: lock timeout, pinned search_path, least-privilege grants,
 * the server-side reason rule, and one audit row per decision.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FILE = "20261026140100_league_staff_sheet_decision.sql";
const sql = readFileSync(join(process.cwd(), "supabase/migrations", FILE), "utf8");
const body = sql.replace(/--[^\n]*/g, "");

describe("M2 league_staff_decide_sheet migration (T029, static)", () => {
  it("is named as the plan requires and sorts after the M1 foundation", () => {
    expect(FILE > "20261026140000_league_phase_a_foundation.sql").toBe(true);
    expect(FILE).toMatch(/^20261026140100_league_staff_sheet_decision\.sql$/);
  });

  it("sets a lock timeout before any DDL", () => {
    expect(body).toMatch(/SET\s+lock_timeout\s*=\s*'8s'/);
    expect(body.indexOf("lock_timeout")).toBeLessThan(body.indexOf("CREATE OR REPLACE FUNCTION"));
  });

  it("declares the agreed signature", () => {
    expect(body).toMatch(
      /CREATE OR REPLACE FUNCTION public\.league_staff_decide_sheet\(\s*p_fixture_id uuid,\s*p_action text,\s*p_reason text,\s*p_events jsonb\s*\)/,
    );
  });

  it("is SECURITY DEFINER with a pinned search_path", () => {
    expect(body).toMatch(/SECURITY DEFINER/);
    expect(body).toMatch(/SET\s+search_path\s*=\s*pg_catalog,\s*public/);
  });

  it("revokes from PUBLIC, anon and authenticated, then grants EXECUTE to authenticated only", () => {
    expect(body).toMatch(
      /REVOKE ALL ON FUNCTION public\.league_staff_decide_sheet\(uuid, text, text, jsonb\)\s+FROM PUBLIC, anon, authenticated/,
    );
    expect(body).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.league_staff_decide_sheet\(uuid, text, text, jsonb\)\s+TO authenticated/,
    );
    expect(body).not.toMatch(/GRANT[^;]*\bTO\b[^;]*\b(anon|PUBLIC)\b/i);
  });

  it("requires a signed-in caller and checks ILWIR competition staff or the league stage grants", () => {
    expect(body).toMatch(/v_actor IS NULL/);
    expect(body).toMatch(/has_role\(v_actor, 'admin'::public\.app_role\)/);
    expect(body).toMatch(/has_role\(v_actor, 'super_admin'::public\.app_role\)/);
    expect(body).toMatch(/has_role\(v_actor, 'tournament_manager'::public\.app_role\)/);
    expect(body).toMatch(/is_league_staff\(v_league, 'results'\)/);
    expect(body).toMatch(/is_league_staff\(v_league, 'disputes'\)/);
  });

  it("refuses an unknown fixture with the same error as a refused caller (no existence oracle)", () => {
    const notFound = body.match(/IF NOT FOUND THEN\s*RAISE EXCEPTION '([^']*)'[^;]*;/);
    expect(notFound).not.toBeNull();
    expect(notFound?.[0]).toMatch(/ERRCODE = '42501'/);
  });

  it("enforces the 8-character reason on the server after trimming", () => {
    expect(body).toMatch(/v_reason := btrim\(coalesce\(p_reason, ''\)\)/);
    expect(body).toMatch(/char_length\(v_reason\) < 8/);
  });

  it("accepts only the four actions", () => {
    expect(body).toMatch(/p_action NOT IN \('confirm', 'uphold', 'amend', 'void'\)/);
  });

  it("locks the fixture row while it decides", () => {
    expect(body).toMatch(/FOR UPDATE OF f/);
  });

  it("writes exactly one admin_audit_log row per decision and does not swallow errors", () => {
    const inserts = body.match(/INSERT INTO public\.admin_audit_log/g) ?? [];
    expect(inserts).toHaveLength(1);
    expect(body).not.toMatch(/WHEN OTHERS/);
  });

  it("never disables the sheet-lock or events guard triggers and never drops or truncates", () => {
    expect(body).not.toMatch(/DISABLE TRIGGER/i);
    expect(body).not.toMatch(/\bDROP\b/i);
    expect(body).not.toMatch(/\bTRUNCATE\b/i);
    expect(body).not.toMatch(/session_replication_role/i);
  });

  it("confirms a sheet by moving it to confirmed (staff override of the two-captain rule)", () => {
    expect(body).toMatch(/v_new_sheet := 'confirmed'/);
    expect(body).toMatch(/This sheet is already confirmed/);
  });

  it("voids a match by moving the fixture to void and leaving the sheet closed (draft)", () => {
    expect(body).toMatch(/v_new_status := 'void'/);
    expect(body).toMatch(/v_new_sheet := 'draft'/);
  });
});
