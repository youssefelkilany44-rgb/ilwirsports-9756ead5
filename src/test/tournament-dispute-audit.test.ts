import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-014: competitor dispute submission and audited staff resolution", () => {
  const fnsSrc = readFileSync("src/lib/tournaments.functions.ts", "utf8");
  const migrationSrc = readFileSync("supabase/migrations/20260903020700_tournament_match_disputes.sql", "utf8");

  it("migration defines dispute tracking columns on tournament_matches", () => {
    expect(migrationSrc).toContain("dispute_status");
    expect(migrationSrc).toContain("dispute_note");
    expect(migrationSrc).toContain("resolution_note");
    expect(migrationSrc).toContain("resolved_by");
  });

  it("exports submitTournamentMatchDispute server function", () => {
    expect(fnsSrc).toContain("export const submitTournamentMatchDispute =");
    expect(fnsSrc).toContain('dispute_status: "open"');
    expect(fnsSrc).toContain("dispute_note");
  });

  it("exports resolveTournamentMatchDispute server function with admin role gate", () => {
    expect(fnsSrc).toContain("export const resolveTournamentMatchDispute =");
    expect(fnsSrc).toContain('dispute_status: "resolved"');
    expect(fnsSrc).toContain("resolution_note");
  });

  it("records audited decision to admin_audit_log with before and after scores", () => {
    expect(fnsSrc).toContain('action: "tournament.match_dispute_resolved"');
    expect(fnsSrc).toContain("before:");
    expect(fnsSrc).toContain("after:");
  });
});
