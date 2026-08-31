import { describe, expect, it } from "vitest";
import {
  competitionRuleFor,
  isSuperTiebreakComplete,
  normalizeRacketDeuceRule,
} from "@/lib/competition-rules";

describe("multi-sport competition rules", () => {
  it("grounds Football 11v11", () => {
    expect(competitionRuleFor("football", "11v11")).toMatchObject({
      starters: 11,
      maxBench: 7,
      periodCount: 2,
      minutesPerPeriod: 45,
      standings: { win: 3, draw: 1, loss: 0 },
    });
  });

  it.each([["5v5", 5], ["6v6", 6]] as const)("grounds Futsal %s rolling substitutions", (format, starters) => {
    expect(competitionRuleFor("futsal", format)).toMatchObject({
      starters,
      substitutions: "rolling",
      periodCount: 2,
      minutesPerPeriod: 20,
      accumulatedFouls: { threshold: 5, penaltyDistanceMetres: 10 },
    });
  });

  it.each(["padel", "tennis", "badminton", "pickleball"] as const)("grounds %s singles and doubles", (sport) => {
    for (const format of ["singles", "doubles"] as const) {
      expect(competitionRuleFor(sport, format)).toMatchObject({
        format,
        deuceRules: ["itf_standard", "three_point", "sudden_death"],
        superTiebreak: { firstTo: 10, winBy: 2 },
      });
    }
  });

  it("keeps the legacy itf value as an explicit canonical mapping", () => {
    expect(normalizeRacketDeuceRule("itf")).toBe("itf_standard");
    expect(normalizeRacketDeuceRule("itf_standard")).toBe("itf_standard");
  });

  it("requires a 10-point, two-point-lead super-tiebreak", () => {
    expect(isSuperTiebreakComplete(10, 8)).toBe(true);
    expect(isSuperTiebreakComplete(11, 10)).toBe(false);
    expect(isSuperTiebreakComplete(12, 10)).toBe(true);
  });

  it("distinguishes Basketball 5v5 from 3x3", () => {
    expect(competitionRuleFor("basketball", "5v5")).toMatchObject({
      starters: 5,
      periodCount: 4,
      minutesPerPeriod: 10,
    });
    expect(competitionRuleFor("basketball", "3x3")).toMatchObject({
      starters: 3,
      periodCount: 1,
      minutesPerPeriod: 10,
      targetScore: 21,
      suddenDeath: true,
    });
  });
});
