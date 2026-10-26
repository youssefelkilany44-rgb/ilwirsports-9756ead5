/**
 * Spec 024 T031 (FR-014, FR-015, SC-002): season leaders boards.
 *
 * Confirmed events only. A void fixture counts for nobody. Own goals are not a goals board entry.
 * Top five each, with equal-rank ties: a player tied on the fifth rank is shown with the top five.
 */
import { describe, expect, it } from "vitest";
import { rankBoard, topFive, type LeaderEvent } from "@/lib/leagues/leaders";

const ev = (over: Partial<LeaderEvent> & { user_id: string }): LeaderEvent => ({
  kind: "goal",
  display_name: `Player ${over.user_id}`,
  fixture_id: "fx-1",
  sheet_status: "confirmed",
  fixture_status: "played",
  ...over,
});

/** n goal events for one player, each on its own fixture so no two share a sheet. */
const goals = (user_id: string, n: number, name?: string): LeaderEvent[] =>
  Array.from({ length: n }, (_, i) =>
    ev({ user_id, display_name: name ?? user_id, fixture_id: `${user_id}-${i}`, kind: "goal" }),
  );

describe("topFive (T031)", () => {
  it("returns an empty list when nothing is recorded (the 'appear after the first event' state)", () => {
    expect(topFive([], "goal")).toEqual([]);
  });

  it("ranks players by count, highest first, with names", () => {
    const events = [...goals("a", 3, "Aisyah"), ...goals("b", 1, "Bella")];
    expect(topFive(events, "goal")).toEqual([
      { user_id: "a", name: "Aisyah", count: 3, rank: 1 },
      { user_id: "b", name: "Bella", count: 1, rank: 2 },
    ]);
  });

  it("counts only confirmed events on played fixtures", () => {
    const events = [
      ...goals("a", 1, "Aisyah"),
      ev({ user_id: "b", display_name: "Bella", fixture_id: "p", sheet_status: "pending_confirm" }),
      ev({ user_id: "c", display_name: "Chen", fixture_id: "d", sheet_status: "disputed" }),
      ev({ user_id: "d", display_name: "Dina", fixture_id: "x", sheet_status: "draft" }),
    ];
    expect(topFive(events, "goal").map((r) => r.user_id)).toEqual(["a"]);
  });

  it("treats a legacy NULL sheet as confirmed, as the standings gate does", () => {
    const events = [ev({ user_id: "a", display_name: "Aisyah", sheet_status: null })];
    expect(topFive(events, "goal")).toEqual([{ user_id: "a", name: "Aisyah", count: 1, rank: 1 }]);
  });

  it("never counts a void fixture, even when its sheet is confirmed", () => {
    const events = [
      ev({ user_id: "a", display_name: "Aisyah", fixture_status: "void", sheet_status: "confirmed" }),
    ];
    expect(topFive(events, "goal")).toEqual([]);
  });

  it("does not count own goals on the goals board", () => {
    const events = [ev({ user_id: "a", display_name: "Aisyah", kind: "own_goal" })];
    expect(topFive(events, "goal")).toEqual([]);
  });

  it("filters by kind: assists, yellow and red each have their own board", () => {
    const events = [
      ev({ user_id: "a", display_name: "Aisyah", kind: "assist" }),
      ev({ user_id: "b", display_name: "Bella", kind: "yellow" }),
      ev({ user_id: "b", display_name: "Bella", kind: "yellow", fixture_id: "fx-2" }),
      ev({ user_id: "c", display_name: "Chen", kind: "red" }),
    ];
    expect(topFive(events, "assist")).toEqual([{ user_id: "a", name: "Aisyah", count: 1, rank: 1 }]);
    expect(topFive(events, "yellow")).toEqual([{ user_id: "b", name: "Bella", count: 2, rank: 1 }]);
    expect(topFive(events, "red")).toEqual([{ user_id: "c", name: "Chen", count: 1, rank: 1 }]);
  });

  it("shows at most five ranks, and keeps a tie on the fifth rank with that rank", () => {
    // Ranks: A=1, B=C=D=2, E=F=5 (the next player after three tied on 2 is 5th, not 4th).
    const events = [
      ...goals("a", 3, "A"),
      ...goals("b", 2, "B"),
      ...goals("c", 2, "C"),
      ...goals("d", 2, "D"),
      ...goals("e", 1, "E"),
      ...goals("f", 1, "F"),
      ...goals("g", 1, "G"),
    ];
    const top = topFive(events, "goal");
    expect(top.map((r) => [r.name, r.rank])).toEqual([
      ["A", 1],
      ["B", 2],
      ["C", 2],
      ["D", 2],
      ["E", 5],
      ["F", 5],
      ["G", 5],
    ]);
  });

  it("drops a player below the fifth rank", () => {
    // Six distinct counts: ranks 1..6. F is sixth and is not shown.
    const events = [
      ...goals("a", 6, "A"),
      ...goals("b", 5, "B"),
      ...goals("c", 4, "C"),
      ...goals("d", 3, "D"),
      ...goals("e", 2, "E"),
      ...goals("f", 1, "F"),
    ];
    const top = topFive(events, "goal").map((r) => r.name);
    expect(top).toEqual(["A", "B", "C", "D", "E"]);
  });
});

describe("rankBoard (full list for the View all page)", () => {
  it("returns every player, not only the top five", () => {
    const events = ["a", "b", "c", "d", "e", "f", "g"].flatMap((id, i) =>
      goals(id, 7 - i, id.toUpperCase()),
    );
    expect(rankBoard(events, "goal")).toHaveLength(7);
    expect(topFive(events, "goal")).toHaveLength(5);
  });
});
