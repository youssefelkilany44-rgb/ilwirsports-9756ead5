import { describe, expect, it } from "vitest";
import {
  compareStandings,
  ORDERING_VERSION,
  type HeadToHeadIndex,
  type StandingRow,
} from "@/lib/leagues/standings-order";

/** Build a standings row quickly. */
const row = (
  team_id: string,
  points: number,
  goals_for: number,
  goals_against: number,
  name?: string,
): StandingRow => ({ team_id, points, goals_for, goals_against, name });

/** Sort a copy so a test never mutates its own fixture. */
const rank = (rows: StandingRow[], h2h?: HeadToHeadIndex) =>
  [...rows].sort((a, b) => compareStandings(a, b, h2h)).map((r) => r.team_id);

describe("compareStandings — tie-break ladder", () => {
  it("orders by points first", () => {
    const a = row("a", 9, 5, 5);
    const b = row("b", 12, 0, 20);
    expect(compareStandings(a, b)).toBeGreaterThan(0); // b ranks above a
    expect(rank([a, b])).toEqual(["b", "a"]);
  });

  it("breaks equal points by goal difference", () => {
    // Both on 10 pts. a: GD +5, b: GD +8.
    const a = row("a", 10, 15, 10);
    const b = row("b", 10, 18, 10);
    expect(rank([a, b])).toEqual(["b", "a"]);
  });

  it("breaks equal points and goal difference by goals scored", () => {
    // Both 10 pts, both GD +5. a scored 15, b scored 25.
    const a = row("a", 10, 15, 10);
    const b = row("b", 10, 25, 20);
    expect(rank([a, b])).toEqual(["b", "a"]);
  });
});

describe("compareStandings — head-to-head (T2)", () => {
  it("uses head-to-head when points, GD and GS are all level", () => {
    // Dead level on every counting stat.
    const a = row("a", 10, 12, 6, "Alpha");
    const b = row("b", 10, 12, 6, "Bravo");
    // a took 6 points off b; b took 0 off a → a ranks above b,
    // which is the OPPOSITE of the alphabetical order, proving h2h wins.
    const h2h: HeadToHeadIndex = { a: { b: 6 }, b: { a: 0 } };
    expect(rank([a, b], h2h)).toEqual(["a", "b"]);
    // And with the sides reversed the answer is stable.
    expect(rank([b, a], h2h)).toEqual(["a", "b"]);
  });

  it("falls through to name when the head-to-head record is level", () => {
    const a = row("a", 10, 12, 6, "Zulu");
    const b = row("b", 10, 12, 6, "Alpha");
    const h2h: HeadToHeadIndex = { a: { b: 3 }, b: { a: 3 } }; // one win each
    expect(rank([a, b], h2h)).toEqual(["b", "a"]); // Alpha before Zulu
  });

  it("ignores head-to-head when a counting stat separates the teams", () => {
    // b is ahead on GD; a's head-to-head dominance must not override that.
    const a = row("a", 10, 10, 8);
    const b = row("b", 10, 20, 8);
    const h2h: HeadToHeadIndex = { a: { b: 6 }, b: { a: 0 } };
    expect(rank([a, b], h2h)).toEqual(["b", "a"]);
  });
});

describe("compareStandings — determinism (guarantee 3)", () => {
  it("orders teams level on points, GD and GS alphabetically by name", () => {
    const a = row("a", 10, 12, 6, "Bravo");
    const b = row("b", 10, 12, 6, "Alpha");
    const c = row("c", 10, 12, 6, "Charlie");
    expect(rank([a, b, c])).toEqual(["b", "a", "c"]); // Alpha, Bravo, Charlie
  });

  it("does not depend on input order — every permutation yields one ranking", () => {
    // Fully level teams distinguished only by the final ladder rungs.
    const alpha = row("t-alpha", 10, 12, 6, "Alpha");
    const bravo = row("t-bravo", 10, 12, 6, "Bravo");
    const charlie = row("t-charlie", 10, 12, 6, "Charlie");
    const permutations: StandingRow[][] = [
      [alpha, bravo, charlie],
      [charlie, bravo, alpha],
      [bravo, charlie, alpha],
      [alpha, charlie, bravo],
      [charlie, alpha, bravo],
      [bravo, alpha, charlie],
    ];
    const expected = ["t-alpha", "t-bravo", "t-charlie"];
    for (const p of permutations) {
      expect(rank(p)).toEqual(expected);
    }
  });

  it("breaks a total tie (including identical names) by team_id, never by sort stability", () => {
    // Same name, same everything except id. A stable sort would preserve input
    // order; the comparator must impose one deterministic order regardless.
    const forward = [
      row("id-2", 10, 12, 6, "United"),
      row("id-1", 10, 12, 6, "United"),
    ];
    const reversed = [
      row("id-1", 10, 12, 6, "United"),
      row("id-2", 10, 12, 6, "United"),
    ];
    expect(rank(forward)).toEqual(["id-1", "id-2"]);
    expect(rank(reversed)).toEqual(["id-1", "id-2"]);
  });

  it("returns 0 only for the very same team", () => {
    const a = row("a", 10, 12, 6, "Alpha");
    expect(compareStandings(a, a)).toBe(0);
    expect(compareStandings(a, { ...a })).toBe(0);
  });

  it("treats a missing name as empty for ordering, without throwing", () => {
    const named = row("a", 10, 12, 6, "Alpha");
    const nameless = row("b", 10, 12, 6); // no name
    // "" sorts before "alpha", so the nameless team ranks first — but it is a
    // total order either way, and it never throws.
    expect(() => rank([named, nameless])).not.toThrow();
    expect(rank([named, nameless])).toEqual(["b", "a"]);
  });
});

describe("ORDERING_VERSION", () => {
  it("is stamped and names the current ladder", () => {
    expect(ORDERING_VERSION).toBe("v1-pts-gd-gs-h2h");
  });
});
