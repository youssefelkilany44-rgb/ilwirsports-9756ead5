import { describe, expect, it } from "vitest";
import {
  compareStandings,
  ORDERING_VERSION,
  orderStandings,
  ORDERING_VERSION_V2,
  type HeadToHeadIndex,
  type StandingRow,
} from "@/lib/leagues/standings-order";

type V2Row = StandingRow & { yellow_cards?: number; red_cards?: number };

const row = (
  team_id: string,
  points: number,
  goals_for: number,
  goals_against: number,
  name?: string,
  yellow_cards?: number,
  red_cards?: number,
): V2Row => ({ team_id, points, goals_for, goals_against, name, yellow_cards, red_cards });

const ids = (rows: { team_id: string }[]) => rows.map((r) => r.team_id);

describe("v1 is unchanged (default and explicit)", () => {
  // Existing v1 fixture: a, b, c all on 10 pts. h2h a>b, b>c, c>a is a cycle
  // and is not the subject here; the point is that v1 output is identical to
  // a plain sort with compareStandings, with or without the version argument.
  const rows: V2Row[] = [
    row("a", 10, 12, 6, "Alpha", 4, 0),
    row("b", 10, 12, 6, "Bravo", 0, 0),
    row("c", 9, 20, 10, "Charlie", 0, 0),
    row("d", 12, 5, 5, "Delta", 1, 0),
  ];
  const h2h: HeadToHeadIndex = { a: { b: 3 }, b: { a: 0 } };

  const plainSort = (rs: StandingRow[]) =>
    [...rs].sort((x, y) => compareStandings(x, y, h2h)).map((r) => r.team_id);

  it("keeps the v1 version string byte-for-byte", () => {
    expect(ORDERING_VERSION).toBe("v1-pts-gd-gs-h2h");
  });

  it("orders v1 exactly like the existing comparator when version is omitted", () => {
    expect(ids(orderStandings(rows, { h2h }))).toEqual(plainSort(rows));
  });

  it("orders v1 exactly like the existing comparator when version is explicit", () => {
    expect(ids(orderStandings(rows, { h2h, tiebreak_version: "v1-pts-gd-gs-h2h" }))).toEqual(
      plainSort(rows),
    );
  });

  it("does not add a staff flag to v1 rows", () => {
    const out = orderStandings(rows, { h2h, tiebreak_version: "v1-pts-gd-gs-h2h" });
    for (const r of out) expect("staff_decision_required" in r).toBe(false);
  });
});

describe("v2 — version string", () => {
  it("exports a distinct v2 version string", () => {
    expect(ORDERING_VERSION_V2).toBe("v2-pts-gd-gs-h2h-fairplay");
    expect(ORDERING_VERSION_V2).not.toBe(ORDERING_VERSION);
  });
});

describe("v2 — head-to-head among teams tied on points, GD and GS", () => {
  it("ranks a tied pair by the head-to-head result", () => {
    const rows = [row("b", 10, 12, 6, "Bravo"), row("a", 10, 12, 6, "Alpha")];
    const h2h: HeadToHeadIndex = { a: { b: 3 }, b: { a: 0 } };
    const out = orderStandings(rows, { h2h, tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    // Alphabetical would be a before b too, so flip the h2h to prove it is used.
    const h2hFlipped: HeadToHeadIndex = { a: { b: 0 }, b: { a: 3 } };
    const out2 = orderStandings(rows, {
      h2h: h2hFlipped,
      tiebreak_version: "v2-pts-gd-gs-h2h-fairplay",
    });
    expect(ids(out)).toEqual(["a", "b"]);
    expect(ids(out2)).toEqual(["b", "a"]);
  });

  it("never reorders on points: a team with more points stays above despite h2h", () => {
    const rows = [row("low", 9, 12, 6, "Zulu"), row("high", 10, 0, 12, "Alpha")];
    const h2h: HeadToHeadIndex = { low: { high: 99 }, high: { low: 0 } };
    const out = orderStandings(rows, { h2h, tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(ids(out)).toEqual(["high", "low"]);
  });

  it("never reorders on goal difference: a better GD stays above despite h2h", () => {
    // Both 10 pts. b has GD +8, a has GD +2. a beat b head-to-head, but GD decides.
    const rows = [row("a", 10, 10, 8, "Alpha"), row("b", 10, 20, 12, "Bravo")];
    const h2h: HeadToHeadIndex = { a: { b: 6 }, b: { a: 0 } };
    const out = orderStandings(rows, { h2h, tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(ids(out)).toEqual(["b", "a"]);
  });

  it("never reorders on goals scored: a higher GS stays above despite h2h", () => {
    // Both 10 pts, both GD +4. b scored more.
    const rows = [row("a", 10, 10, 6, "Alpha"), row("b", 10, 14, 10, "Bravo")];
    const h2h: HeadToHeadIndex = { a: { b: 6 }, b: { a: 0 } };
    const out = orderStandings(rows, { h2h, tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(ids(out)).toEqual(["b", "a"]);
  });
});

describe("v2 — fair play after head-to-head (red = 3 yellows)", () => {
  it("ranks the team with fewer cards higher when h2h is level", () => {
    const rows = [
      row("dirty", 10, 12, 6, "Alpha", 4, 0), // 4 points of cards
      row("clean", 10, 12, 6, "Zulu", 1, 0), // 1 point of cards
    ];
    const out = orderStandings(rows, { tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(ids(out)).toEqual(["clean", "dirty"]);
  });

  it("counts a red card as three yellows", () => {
    // red = 3 cards. 2 yellows = 2 cards < 1 red = 3 cards.
    const rows = [row("red", 10, 12, 6, "Alpha", 0, 1), row("twoYellow", 10, 12, 6, "Bravo", 2, 0)];
    const out = orderStandings(rows, { tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(ids(out)).toEqual(["twoYellow", "red"]);
  });

  it("treats a red card as equal to three yellows", () => {
    // Equal discipline (3 vs 3); must fall through, so both are still tied and flagged.
    const rows = [
      row("red", 10, 12, 6, "Alpha", 0, 1),
      row("threeYellow", 10, 12, 6, "Bravo", 3, 0),
    ];
    const out = orderStandings(rows, { tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(out.every((r) => r.staff_decision_required === true)).toBe(true);
  });

  it("treats missing card counts as zero", () => {
    const rows = [row("noData", 10, 12, 6, "Alpha"), row("oneYellow", 10, 12, 6, "Bravo", 1, 0)];
    const out = orderStandings(rows, { tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(ids(out)).toEqual(["noData", "oneYellow"]);
  });
});

describe("v2 — still-tied teams are flagged for staff", () => {
  it("flags teams still level after h2h and fair play", () => {
    const rows = [
      row("a", 10, 12, 6, "Alpha", 2, 0),
      row("b", 10, 12, 6, "Bravo", 2, 0),
      row("c", 8, 3, 3, "Charlie", 0, 0),
    ];
    const out = orderStandings(rows, { tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    const byId = Object.fromEntries(out.map((r) => [r.team_id, r]));
    expect(byId.a.staff_decision_required).toBe(true);
    expect(byId.b.staff_decision_required).toBe(true);
    expect(byId.c.staff_decision_required).toBe(false);
  });

  it("does not flag a team separated from the others by any rung", () => {
    const rows = [row("a", 10, 12, 6, "Alpha", 0, 0), row("b", 10, 12, 6, "Bravo", 5, 0)];
    const out = orderStandings(rows, { tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(out.every((r) => r.staff_decision_required === false)).toBe(true);
  });

  it("is deterministic regardless of input order for flagged teams", () => {
    const x = row("x", 10, 12, 6, "Alpha");
    const y = row("y", 10, 12, 6, "Bravo");
    const one = orderStandings([x, y], { tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    const two = orderStandings([y, x], { tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(ids(one)).toEqual(ids(two));
  });

  it("does not mutate its input array", () => {
    const rows = [row("b", 10, 12, 6, "Bravo"), row("a", 10, 12, 6, "Alpha")];
    const snapshot = ids(rows);
    orderStandings(rows, { tiebreak_version: "v2-pts-gd-gs-h2h-fairplay" });
    expect(ids(rows)).toEqual(snapshot);
  });
});
