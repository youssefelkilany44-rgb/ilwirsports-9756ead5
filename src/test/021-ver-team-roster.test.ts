// 021 T063 / FR-047 (TLG-FR-01..14) — characterization of the per-sport roster rules. These pin the bounds that a
// team wizard and the registration server both read. Server-side enforcement is not exercised here.
import { describe, expect, it } from "vitest";
import { rosterRule, validateRosterSize } from "@/lib/roster-rules";

describe("VER team roster — the per-sport bounds", () => {
  it("a futsal side needs at least 5 and at most 14, and both bounds are inclusive", () => {
    expect(validateRosterSize("futsal", 5)).toBeNull();
    expect(validateRosterSize("futsal", 14)).toBeNull();
    expect(validateRosterSize("futsal", 4)).toBe("Futsal requires at least 5 players (5v5 + up to 9 subs)");
    expect(validateRosterSize("futsal", 15)).toBe("Futsal allows at most 14 players (5v5 + up to 9 subs)");
  });

  it("a doubles racquet side needs a pair, and allows at most 6", () => {
    expect(validateRosterSize("padel", 1)).toBe("Padel requires at least 2 players (Doubles pair + up to 4 subs)");
    expect(validateRosterSize("padel", 2)).toBeNull();
    expect(validateRosterSize("padel", 6)).toBeNull();
    expect(validateRosterSize("padel", 7)).toBe("Padel allows at most 6 players (Doubles pair + up to 4 subs)");
  });

  it("a football side fields 11 and allows at most 23", () => {
    expect(validateRosterSize("football", 10)).toMatch(/requires at least 11/);
    expect(validateRosterSize("football", 23)).toBeNull();
    expect(validateRosterSize("football", 24)).toMatch(/allows at most 23/);
  });
});

describe("VER team roster — slug resolution", () => {
  it("the slug is case-insensitive", () => {
    expect(rosterRule("FUTSAL").sport).toBe("Futsal");
    expect(rosterRule("Padel").sport).toBe("Padel");
  });

  it("a missing or unknown sport falls back to the permissive general rule, so no sport is blocked", () => {
    expect(rosterRule(null)).toEqual({ sport: "General", min: 2, max: 30, label: "2–30 players" });
    expect(rosterRule("darts").sport).toBe("General");
    expect(validateRosterSize("darts", 2)).toBeNull();
    expect(validateRosterSize("darts", 30)).toBeNull();
  });

  it("OBSERVED, recorded for the owner: a slug that merely contains a known sport takes that sport's bounds", () => {
    expect(rosterRule("beach-volleyball").sport).toBe("Volleyball");
  });
});
