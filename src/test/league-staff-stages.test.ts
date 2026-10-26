import { describe, expect, it } from "vitest";
import {
  canAct,
  isStaffStage,
  STAFF_STAGE_KEYS,
  type LeagueStaffGrant,
} from "@/lib/leagues/staff-stages";

const LEAGUE = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-10-26T12:00:00Z");
const FUTURE = "2026-12-31T00:00:00Z";
const PAST = "2026-10-01T00:00:00Z";

const grant = (overrides: Partial<LeagueStaffGrant> = {}): LeagueStaffGrant => ({
  league_id: LEAGUE,
  stages: ["results", "disputes"],
  expires_at: FUTURE,
  revoked_at: null,
  ...overrides,
});

describe("staff stage keys", () => {
  it("has exactly seven stage keys in the documented order", () => {
    expect([...STAFF_STAGE_KEYS]).toEqual([
      "setup",
      "teams",
      "fixtures",
      "results",
      "disputes",
      "media",
      "close",
    ]);
  });

  it("never includes admin as a stage value", () => {
    expect((STAFF_STAGE_KEYS as readonly string[]).includes("admin")).toBe(false);
    expect(isStaffStage("admin")).toBe(false);
  });

  it("recognises every key and rejects anything else", () => {
    for (const key of STAFF_STAGE_KEYS) expect(isStaffStage(key)).toBe(true);
    expect(isStaffStage("RESULTS")).toBe(false);
    expect(isStaffStage("")).toBe(false);
    expect(isStaffStage(undefined)).toBe(false);
  });
});

describe("canAct — grant scope", () => {
  it("allows a stage the grant holds, for its own league, while live", () => {
    expect(canAct("results", grant(), LEAGUE, NOW)).toBe(true);
  });

  it("refuses a grant for another league", () => {
    expect(canAct("results", grant({ league_id: OTHER }), LEAGUE, NOW)).toBe(false);
  });

  it("refuses a missing grant", () => {
    expect(canAct("results", null, LEAGUE, NOW)).toBe(false);
    expect(canAct("results", undefined, LEAGUE, NOW)).toBe(false);
  });

  it("refuses a stage whose bit the grant does not hold", () => {
    expect(canAct("close", grant(), LEAGUE, NOW)).toBe(false);
    expect(canAct("setup", grant({ stages: [] }), LEAGUE, NOW)).toBe(false);
  });
});

describe("canAct — expiry and revocation", () => {
  it("refuses an expired grant", () => {
    expect(canAct("results", grant({ expires_at: PAST }), LEAGUE, NOW)).toBe(false);
  });

  it("refuses a grant that expires exactly now", () => {
    expect(canAct("results", grant({ expires_at: NOW.toISOString() }), LEAGUE, NOW)).toBe(false);
  });

  it("refuses a revoked grant even when unexpired", () => {
    expect(canAct("results", grant({ revoked_at: "2026-10-20T00:00:00Z" }), LEAGUE, NOW)).toBe(
      false,
    );
  });

  it("allows a grant with no expiry (null) while not revoked", () => {
    expect(canAct("results", grant({ expires_at: null }), LEAGUE, NOW)).toBe(true);
  });

  it("fails closed on an unparseable expiry", () => {
    expect(canAct("results", grant({ expires_at: "not-a-date" }), LEAGUE, NOW)).toBe(false);
  });
});

describe("canAct — stage vocabulary", () => {
  it("refuses an unknown stage even if the grant lists it", () => {
    expect(canAct("admin" as never, grant({ stages: ["admin"] }), LEAGUE, NOW)).toBe(false);
  });
});
