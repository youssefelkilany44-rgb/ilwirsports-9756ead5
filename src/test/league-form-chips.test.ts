/**
 * Spec 024 T013 (FR-004, SC-002): the last-five form chips.
 * Confirmed fixtures only, newest last, at most five.
 */
import { describe, expect, it } from "vitest";
import { lastFiveForm } from "@/lib/leagues/form";
import type { MatchweekFixture } from "@/lib/leagues/matchweek-status";

const HOME = "team-home";
const AWAY = "team-away";
const OTHER = "team-other";

function row(
  round: number,
  home: string,
  away: string,
  h: number,
  a: number,
  over: Partial<MatchweekFixture & { home_team_id: string; away_team_id: string }> = {},
) {
  return {
    round,
    status: "played",
    sheet_status: "confirmed",
    home_score: h,
    away_score: a,
    scheduled_at: null,
    home_team_id: home,
    away_team_id: away,
    ...over,
  };
}

describe("lastFiveForm (T013)", () => {
  it("returns an empty list for a team with no confirmed results", () => {
    expect(lastFiveForm([], HOME)).toEqual([]);
    expect(
      lastFiveForm(
        [row(1, HOME, AWAY, 2, 0, { status: "scheduled", sheet_status: "draft" })],
        HOME,
      ),
    ).toEqual([]);
  });

  it("reads home and away sides, newest result last", () => {
    const rows = [
      row(1, HOME, AWAY, 0, 2), // home loss -> L
      row(2, OTHER, HOME, 1, 1), // away draw -> D
      row(3, HOME, OTHER, 3, 1), // home win -> W
      row(4, AWAY, HOME, 0, 4), // away win -> W
    ];
    expect(lastFiveForm(rows, HOME)).toEqual(["L", "D", "W", "W"]);
  });

  it("keeps only the five most recent results", () => {
    const rows = [1, 2, 3, 4, 5, 6, 7].map((r) =>
      r === 7 ? row(r, HOME, AWAY, 0, 2) : row(r, HOME, AWAY, 2, 0),
    );
    // Rounds 1-6 are wins, round 7 is a loss; the window is rounds 3-7.
    expect(lastFiveForm(rows, HOME)).toEqual(["W", "W", "W", "W", "L"]);
  });

  it("never counts a pending score", () => {
    const rows = [
      row(1, HOME, AWAY, 2, 0),
      row(2, HOME, AWAY, 9, 0, { sheet_status: "pending_confirm" }),
    ];
    expect(lastFiveForm(rows, HOME)).toEqual(["W"]);
  });

  it("ignores unplayed fixtures and void fixtures", () => {
    const rows = [
      row(1, HOME, AWAY, 1, 1),
      row(2, HOME, AWAY, 0, 0, { status: "void" }),
      row(3, HOME, AWAY, 0, 0, { status: "postponed" }),
    ];
    expect(lastFiveForm(rows, HOME)).toEqual(["D"]);
  });
});
