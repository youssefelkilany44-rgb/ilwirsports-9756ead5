/**
 * Verifies the validateSearch UUID safeguard on /tournaments/new and
 * /leagues/new — invalid clubId values are coerced to undefined and the
 * clubIdInvalid flag is raised so the route can render a friendly banner
 * instead of forwarding a bogus club context to the create mutation.
 */
import { describe, it, expect } from "vitest";
import { Route as TournamentsNewRoute } from "@/routes/tournaments.new";
import { Route as LeaguesNewRoute } from "@/routes/leagues.new";
import { normalizeListClubPlansInput } from "@/lib/club-fees.functions";

const VALID = "11111111-2222-3333-4444-555555555555";

function run(route: any, input: Record<string, unknown>) {
  return route.options.validateSearch(input);
}

describe.each([
  ["tournaments.new", TournamentsNewRoute],
  ["leagues.new", LeaguesNewRoute],
] as const)("%s validateSearch clubId safeguard", (_label, route) => {
  it("accepts a valid UUID", () => {
    expect(run(route, { clubId: VALID })).toEqual({
      clubId: VALID,
      clubIdInvalid: false,
    });
  });

  it("flags a non-UUID string as invalid and clears clubId", () => {
    expect(run(route, { clubId: "not-a-uuid" })).toEqual({
      clubId: undefined,
      clubIdInvalid: true,
    });
  });

  it("flags an empty/whitespace string as no club (not invalid)", () => {
    expect(run(route, { clubId: "   " })).toEqual({
      clubId: undefined,
      clubIdInvalid: false,
    });
  });

  it("ignores non-string clubId without flagging invalid", () => {
    expect(run(route, { clubId: 42 })).toEqual({
      clubId: undefined,
      clubIdInvalid: false,
    });
    expect(run(route, {})).toEqual({
      clubId: undefined,
      clubIdInvalid: false,
    });
  });

  it("rejects a UUID with surrounding garbage", () => {
    expect(run(route, { clubId: `${VALID}; drop table` })).toEqual({
      clubId: undefined,
      clubIdInvalid: true,
    });
  });
});

describe("listClubPlans clubId safeguard", () => {
  it("accepts UUID club ids", () => {
    expect(normalizeListClubPlansInput({ clubId: VALID })).toEqual({
      clubId: VALID,
      includeInactive: undefined,
    });
  });

  it("accepts slug club ids without throwing", () => {
    expect(normalizeListClubPlansInput({ clubId: "swimming-uala-umpur-club" })).toEqual({
      clubId: "swimming-uala-umpur-club",
      includeInactive: undefined,
    });
  });

  it("soft-falls back for invalid or missing club ids", () => {
    expect(normalizeListClubPlansInput({ clubId: "" })).toEqual({
      clubId: "",
      includeInactive: false,
    });
    expect(normalizeListClubPlansInput({ clubId: 42 })).toEqual({
      clubId: "",
      includeInactive: false,
    });
  });
});
