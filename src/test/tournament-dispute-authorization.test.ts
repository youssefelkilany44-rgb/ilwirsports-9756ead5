/**
 * T003-014 regression — `submitTournamentMatchDispute` must be authorization-gated.
 *
 * The handler fetched the match, selected `home_team_id` / `away_team_id`, and
 * then wrote `dispute_status: "open"` without ever checking the caller against
 * either team. The RLS policy on `tournament_matches` ("matches admin manage")
 * does not cover a non-manager, so **any authenticated user could open a dispute
 * on any match in any tournament.**
 *
 * That became consequential once a resolved dispute started advancing the
 * bracket: an outsider could freeze a match, or bait staff into a ruling that
 * moves a team through the draw.
 *
 * `resolveTournamentMatchDispute` already gates on `has_role(...,'admin')` — this
 * pins the same discipline on the submit path, plus the participant branch.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(process.cwd(), "src/lib/tournaments.functions.ts"), "utf8");

const bodyOf = (startMarker: string, endMarker: string) => {
  const start = src.indexOf(startMarker);
  const end = src.indexOf(endMarker, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
};

describe("submitTournamentMatchDispute › authorization", () => {
  const submitFn = bodyOf(
    "export const submitTournamentMatchDispute",
    "export const resolveTournamentMatchDispute",
  );

  it("checks the caller before it opens the dispute", () => {
    const authzAt = submitFn.indexOf("only a participant in this match may open a dispute");
    const writeAt = submitFn.indexOf('dispute_status: "open"');
    expect(authzAt).toBeGreaterThan(-1);
    expect(writeAt).toBeGreaterThan(-1);
    // The gate must precede the write, not follow it.
    expect(authzAt).toBeLessThan(writeAt);
  });

  it("admits staff via the same has_role admin gate the resolve path uses", () => {
    expect(submitFn).toContain('supabase.rpc("has_role"');
    expect(submitFn).toContain('_role: "admin"');
  });

  it("admits a captain of either team in this match", () => {
    // home_team_id / away_team_id are tournament_teams.id, and captain_id is the
    // participant authority on that table.
    expect(submitFn).toContain("home_team_id");
    expect(submitFn).toContain("away_team_id");
    expect(submitFn).toMatch(/from\("tournament_teams"\)/);
    expect(submitFn).toContain('.eq("captain_id", userId)');
  });

  it("fails closed — no authorization path returns without a check", () => {
    // A match with no teams yet (both ids null) must not fall through as allowed.
    expect(submitFn).toContain("if (!authorized)");
    expect(submitFn).toMatch(/teamIds\.length > 0/);
  });

  it("still refuses a second dispute while one is open", () => {
    expect(submitFn).toContain('dispute_status === "open"');
    expect(submitFn).toContain("A dispute is already open for this match");
  });
});
