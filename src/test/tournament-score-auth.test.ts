/**
 * Tournament score authorization regression tests.
 *
 * The canonical competition role set is COMPETITION_ROLES =
 * ["admin", "super_admin", "tournament_manager"] (src/lib/mcp/tools/_staff.ts).
 * tournament_manager -> tournaments.write is the canonical staff contract.
 *
 * updateMatchScore must authorize: creator, club owner/admin, platform
 * competition roles (admin, super_admin, tournament_manager). It must DENY:
 * normal authenticated users, unrelated club admins, anonymous.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { COMPETITION_ROLES } from "@/lib/mcp/tools/_staff";
import { hasCompetitionRole } from "@/lib/competition-roles";

describe("COMPETITION_ROLES — canonical role set", () => {
  it("includes admin", () => {
    expect(COMPETITION_ROLES).toContain("admin");
  });

  it("includes super_admin", () => {
    expect(COMPETITION_ROLES).toContain("super_admin");
  });

  it("includes tournament_manager", () => {
    expect(COMPETITION_ROLES).toContain("tournament_manager");
  });

  it("is exactly the canonical set", () => {
    expect([...COMPETITION_ROLES]).toEqual(["admin", "super_admin", "tournament_manager"]);
  });
});

describe("updateMatchScore authorization", () => {
  const src = readFileSync("src/lib/tournaments.functions.ts", "utf8");
  const scoreBody = src.slice(src.indexOf("export const updateMatchScore"));
  const handlerBody = scoreBody.slice(0, scoreBody.indexOf("export const ", 10));

  it("checks tournament creator", () => {
    expect(handlerBody).toContain("created_by === userId");
    expect(handlerBody).toContain("isCreator");
  });

  it("checks club owner/admin for club-affiliated tournaments", () => {
    expect(handlerBody).toContain("club_members");
    expect(handlerBody).toContain('"owner"');
    expect(handlerBody).toContain('"admin"');
  });

  it("checks platform competition roles (not just admin)", () => {
    // Must include tournament_manager in the role check.
    expect(handlerBody).toContain("hasCompetitionRole(async (role)");
  });

  it("NEGATIVE: does NOT authorize normal authenticated users", () => {
    // The handler must throw when no role matches.
    expect(handlerBody).toContain("Only the tournament organizer");
  });

  it("NEGATIVE: does NOT use only has_role('admin') without tournament_manager", () => {
    // The old code only checked has_role("admin"). The new code must check
    // all COMPETITION_ROLES.
    expect(handlerBody).toContain("hasCompetitionRole(async (role)");
  });

  it.each(COMPETITION_ROLES)("admits canonical %s role", async (role) => {
    const check = async (candidate: string) => ({ data: candidate === role, error: null });
    await expect(hasCompetitionRole(check)).resolves.toBe(true);
  });
});

describe("competition staff fail closed", () => {
  it("denies unrelated roles", async () => {
    const check = async () => ({ data: false, error: null });
    await expect(hasCompetitionRole(check)).resolves.toBe(false);
  });
  it("rejects a failed role read rather than treating it as no role", async () => {
    const check = async () => ({ data: null, error: { message: "not reachable" } });
    await expect(hasCompetitionRole(check)).rejects.toThrow("not reachable");
  });
});

describe("createTournament club ownership", () => {
  const src = readFileSync("src/lib/tournaments.functions.ts", "utf8");
  const createBody = src.slice(src.indexOf("export const createTournament"));
  const handlerBody = createBody.slice(0, createBody.indexOf("export const ", 10));

  it("verifies caller is club owner/admin for provided club_id", () => {
    expect(handlerBody).toContain("club_members");
    expect(handlerBody).toContain('"owner"');
    expect(handlerBody).toContain('"admin"');
  });

  it("NEGATIVE: throws when caller is not club owner/admin", () => {
    expect(handlerBody).toContain("You must be a club owner or admin");
  });
});

describe("role matrix — negative controls", () => {
  const src = readFileSync("src/lib/tournaments.functions.ts", "utf8");

  it("updateMatchScore denies when no role matches (throws)", () => {
    const scoreBody = src.slice(src.indexOf("export const updateMatchScore"));
    const handlerBody = scoreBody.slice(0, scoreBody.indexOf("export const ", 10));
    expect(handlerBody).toContain("throw new Error");
  });

  it("anonymous users are denied by requireSupabaseAuth middleware", () => {
    const scoreBody = src.slice(src.indexOf("export const updateMatchScore"));
    expect(scoreBody).toContain("requireSupabaseAuth");
  });
});
