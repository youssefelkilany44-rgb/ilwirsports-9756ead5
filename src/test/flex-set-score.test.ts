import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  deuceFormatLabel,
  formatSet,
  matchWinner,
  needsTiebreak,
  setWinner,
  validateReport,
  validateSet,
} from "@/lib/flex-set-score";

/**
 * Flex match reporting rules. The HUD previously captured games only, so a
 * 7-6 (7-5) and a 7-6 (12-10) were indistinguishable and a deciding super
 * tie-break could not be expressed at all.
 */

describe("needsTiebreak", () => {
  it("asks for a tiebreak on 7-6 either way round", () => {
    expect(needsTiebreak({ a: 7, b: 6 })).toBe(true);
    expect(needsTiebreak({ a: 6, b: 7 })).toBe(true);
  });
  it("does not ask on an ordinary set", () => {
    expect(needsTiebreak({ a: 6, b: 3 })).toBe(false);
    expect(needsTiebreak({ a: 7, b: 5 })).toBe(false);
  });
  it("never asks on a super tie-break — it IS the tiebreak", () => {
    expect(needsTiebreak({ a: 10, b: 7, superTb: true })).toBe(false);
  });
});

describe("setWinner", () => {
  it("decides an ordinary set by games", () => {
    expect(setWinner({ a: 6, b: 4 })).toBe("a");
    expect(setWinner({ a: 4, b: 6 })).toBe("b");
  });
  it("leaves a level set undecided", () => {
    expect(setWinner({ a: 6, b: 6 })).toBeNull();
  });
  it("requires 10 and a margin of 2 in a super tie-break", () => {
    expect(setWinner({ a: 10, b: 8, superTb: true })).toBe("a");
    expect(setWinner({ a: 9, b: 7, superTb: true })).toBeNull(); // short of 10
    expect(setWinner({ a: 10, b: 9, superTb: true })).toBeNull(); // margin of 1
    expect(setWinner({ a: 13, b: 11, superTb: true })).toBe("a"); // extended
  });
});

describe("validateSet", () => {
  it("rejects a level set", () => {
    expect(validateSet({ a: 6, b: 6 }, 0)).toMatch(/level/i);
  });
  it("demands the tiebreak points on a 7-6", () => {
    expect(validateSet({ a: 7, b: 6 }, 0)).toMatch(/tiebreak points/i);
  });
  it("rejects a tiebreak won by the player who lost the set", () => {
    expect(validateSet({ a: 7, b: 6, ta: 5, tb: 7 }, 0)).toMatch(/match the set winner/i);
  });
  it("rejects a tiebreak that did not reach 7 or was not won by 2", () => {
    expect(validateSet({ a: 7, b: 6, ta: 6, tb: 4 }, 0)).toMatch(/runs to 7/i);
    expect(validateSet({ a: 7, b: 6, ta: 7, tb: 6 }, 0)).toMatch(/won by 2/i);
  });
  it("accepts a well-formed tiebreak, including an extended one", () => {
    expect(validateSet({ a: 7, b: 6, ta: 7, tb: 5 }, 0)).toBeNull();
    expect(validateSet({ a: 7, b: 6, ta: 12, tb: 10 }, 0)).toBeNull();
  });
  it("holds a super tie-break to 10, win by 2", () => {
    expect(validateSet({ a: 9, b: 5, superTb: true }, 2)).toMatch(/runs to 10/i);
    expect(validateSet({ a: 10, b: 9, superTb: true }, 2)).toMatch(/won by 2/i);
    expect(validateSet({ a: 10, b: 8, superTb: true }, 2)).toBeNull();
  });
});

describe("matchWinner + validateReport", () => {
  it("takes the majority of decided sets", () => {
    expect(matchWinner([{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 10, b: 8, superTb: true }])).toBe("a");
  });
  it("returns null when the sets are level", () => {
    expect(matchWinner([{ a: 6, b: 4 }, { a: 3, b: 6 }])).toBeNull();
  });
  it("blocks a level report rather than inventing a winner", () => {
    expect(validateReport([{ a: 6, b: 4 }, { a: 3, b: 6 }])).toMatch(/level/i);
  });
  it("blocks an empty report", () => {
    expect(validateReport([])).toMatch(/at least one set/i);
  });
  it("passes a real 3-set match decided by a super tie-break", () => {
    expect(
      validateReport([
        { a: 7, b: 6, ta: 7, tb: 5 },
        { a: 4, b: 6 },
        { a: 10, b: 8, superTb: true },
      ]),
    ).toBeNull();
  });
  it("surfaces the FIRST problem, so the player fixes one thing at a time", () => {
    expect(validateReport([{ a: 6, b: 6 }, { a: 7, b: 6 }])).toMatch(/Set 1/);
  });
});

describe("formatSet", () => {
  it("annotates a tiebreak with the loser's points", () => {
    expect(formatSet({ a: 7, b: 6, ta: 7, tb: 5 })).toBe("7-6 (5)");
  });
  it("leaves an ordinary set and a super tie-break plain", () => {
    expect(formatSet({ a: 6, b: 3 })).toBe("6-3");
    expect(formatSet({ a: 10, b: 8, superTb: true })).toBe("10-8");
  });
});

describe("deuceFormatLabel", () => {
  it("names all three stored formats", () => {
    expect(deuceFormatLabel("itf")).toMatch(/ITF/);
    expect(deuceFormatLabel("three_point")).toMatch(/3-Point/);
    expect(deuceFormatLabel("sudden_death")).toMatch(/Golden Point/);
  });
  it("echoes an unknown key instead of blanking the header", () => {
    expect(deuceFormatLabel("no_ad")).toBe("no_ad");
    expect(deuceFormatLabel(null)).toBeNull();
  });
});

describe("server accepts the tiebreak fields it is sent", () => {
  const src = readFileSync(join(process.cwd(), "src/lib/flex-leagues.functions.ts"), "utf8");

  it("declares ta/tb/superTb — zod strips undeclared keys, silently losing them", () => {
    expect(src).toContain("SET_SCORE_SCHEMA");
    expect(src).toContain("ta: z.number().int().min(0).optional()");
    expect(src).toContain("tb: z.number().int().min(0).optional()");
    expect(src).toContain("superTb: z.boolean().optional()");
  });

  it("shares one schema across report / dispute-counter / organizer-resolve", () => {
    // Three call sites: reportFlexResult, disputeFlexResult, organizerResolveDispute.
    const uses = src.match(/z\.array\(SET_SCORE_SCHEMA\)/g) ?? [];
    expect(uses.length).toBe(3);
    // The old inline shape must be gone everywhere, or one path still drops tiebreaks.
    expect(src).not.toMatch(/z\.object\(\{ a: z\.number\(\)\.int\(\)\.min\(0\), b: z/);
  });
});
