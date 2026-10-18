// 021 T062 / FR-047 (FLX-FR-01, 02, 04..07, 09..13) — characterization of the flex result-report rules. These pin
// current behaviour. Observed behaviour that may be a defect for the owner is recorded in evidence/lane-ver.md.
import { describe, expect, it } from "vitest";
import {
  deuceFormatLabel,
  formatSet,
  matchWinner,
  needsTiebreak,
  setWinner,
  validateReport,
  validateReportedWinner,
  validateSet,
} from "@/lib/flex-set-score";

describe("VER flex — a set's winner and tiebreak", () => {
  it("7-6 needs a tiebreak; 6-6 and 7-5 do not", () => {
    expect(needsTiebreak({ a: 7, b: 6 })).toBe(true);
    expect(needsTiebreak({ a: 6, b: 7 })).toBe(true);
    expect(needsTiebreak({ a: 6, b: 6 })).toBe(false);
    expect(needsTiebreak({ a: 7, b: 5 })).toBe(false);
  });

  it("a standard set is decided by games, and a level set has no winner yet", () => {
    expect(setWinner({ a: 6, b: 3 })).toBe("a");
    expect(setWinner({ a: 2, b: 6 })).toBe("b");
    expect(setWinner({ a: 6, b: 6 })).toBeNull();
  });

  it("a super tie-break is first to 10 and won by 2, judged on its own numbers", () => {
    expect(setWinner({ a: 10, b: 8, superTb: true })).toBe("a");
    expect(setWinner({ a: 9, b: 10, superTb: true })).toBeNull();
    expect(setWinner({ a: 11, b: 10, superTb: true })).toBeNull();
    expect(setWinner({ a: 12, b: 10, superTb: true })).toBe("a");
  });
});

describe("VER flex — per-set validation messages", () => {
  it("a level set and a negative score are refused with a set number", () => {
    expect(validateSet({ a: 4, b: 4 }, 0)).toBe("Set 1: a set cannot be level");
    expect(validateSet({ a: -1, b: 6 }, 1)).toBe("Set 2: scores cannot be negative");
  });

  it("a 7-6 set needs tiebreak points, a tiebreak to 7 won by 2, and a tiebreak that matches the set winner", () => {
    expect(validateSet({ a: 7, b: 6 }, 0)).toBe("Set 1: enter the tiebreak points");
    expect(validateSet({ a: 7, b: 6, ta: 5, tb: 7 }, 0)).toBe("Set 1: the tiebreak must match the set winner");
    expect(validateSet({ a: 7, b: 6, ta: 5, tb: 4 }, 0)).toBe("Set 1: a tiebreak runs to 7");
    expect(validateSet({ a: 7, b: 6, ta: 8, tb: 7 }, 0)).toBe("Set 1: a tiebreak must be won by 2");
    expect(validateSet({ a: 7, b: 6, ta: 7, tb: 5 }, 0)).toBeNull();
  });

  it("a super tie-break runs to 10 and is won by 2", () => {
    expect(validateSet({ a: 9, b: 4, superTb: true }, 2)).toBe("Set 3: a super tie-break runs to 10");
    expect(validateSet({ a: 10, b: 9, superTb: true }, 2)).toBe("Set 3: a super tie-break must be won by 2");
    expect(validateSet({ a: 10, b: 8, superTb: true }, 2)).toBeNull();
  });

  it("OBSERVED, recorded for the owner: a standard set such as 7-2 is accepted, though standard scoring cannot end there", () => {
    expect(validateSet({ a: 7, b: 2 }, 0)).toBeNull();
  });
});

describe("VER flex — the report as a whole", () => {
  it("a report needs at least one set, and level sets have no winner", () => {
    expect(validateReport([])).toBe("Add at least one set");
    expect(validateReport([{ a: 6, b: 3 }, { a: 3, b: 6 }])).toBe("The sets are level — this match has no winner");
    expect(matchWinner([{ a: 6, b: 3 }, { a: 3, b: 6 }])).toBeNull();
  });

  it("the match winner is the side that won more sets", () => {
    expect(matchWinner([{ a: 6, b: 3 }, { a: 6, b: 4 }])).toBe("a");
    expect(matchWinner([{ a: 3, b: 6 }, { a: 4, b: 6 }, { a: 6, b: 2 }])).toBe("b");
  });

  it("the server refuses a declared winner that the sets do not produce", () => {
    const sets = [{ a: 6, b: 3 }, { a: 6, b: 4 }];
    expect(validateReportedWinner(sets, "a")).toBeNull();
    expect(validateReportedWinner(sets, "b")).toBe("The reported winner (side B) does not match the sets (side A)");
  });

  it("a report with an invalid set is refused with that set's message, before any winner check", () => {
    expect(validateReportedWinner([{ a: 7, b: 6 }], "a")).toBe("Set 1: enter the tiebreak points");
  });
});

describe("VER flex — display", () => {
  it("formats a tiebreak set with the loser's tiebreak points, and a super tie-break without them", () => {
    expect(formatSet({ a: 7, b: 6, ta: 7, tb: 5 })).toBe("7-6 (5)");
    expect(formatSet({ a: 6, b: 3 })).toBe("6-3");
    expect(formatSet({ a: 10, b: 8, superTb: true })).toBe("10-8");
  });

  it("labels the known deuce formats and echoes an unknown key", () => {
    expect(deuceFormatLabel("itf")).toBe("ITF Standard (+2)");
    expect(deuceFormatLabel("sudden_death")).toBe("Sudden Death Golden Point");
    expect(deuceFormatLabel("custom_x")).toBe("custom_x");
    expect(deuceFormatLabel("  ")).toBeNull();
  });
});
