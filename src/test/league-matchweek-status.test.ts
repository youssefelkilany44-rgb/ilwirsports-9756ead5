/**
 * Spec 024 T012 (FR-002, FR-003, SC-002): the league status line.
 * Only confirmed scores count. A pending score must never reach the output.
 */
import { describe, expect, it } from "vitest";
import { matchweekStatus, type MatchweekFixture } from "@/lib/leagues/matchweek-status";

const NOW = new Date("2026-10-26T04:00:00Z");

function fx(over: Partial<MatchweekFixture> & { round: number }): MatchweekFixture {
  return {
    status: "scheduled",
    sheet_status: "draft",
    home_score: null,
    away_score: null,
    scheduled_at: null,
    ...over,
  };
}

const confirmed = (round: number, h: number, a: number, at: string | null = null) =>
  fx({
    round,
    status: "played",
    sheet_status: "confirmed",
    home_score: h,
    away_score: a,
    scheduled_at: at,
  });

describe("matchweekStatus (T012)", () => {
  it("returns null when there are no fixtures", () => {
    expect(matchweekStatus([], NOW)).toBeNull();
  });

  it("returns null before matchweek 1 completes, even with a pending score on it", () => {
    const rows = [
      confirmed(1, 2, 1),
      fx({
        round: 1,
        status: "played",
        sheet_status: "pending_confirm",
        home_score: 3,
        away_score: 0,
      }),
      fx({ round: 2, scheduled_at: "2026-11-05T12:00:00Z" }),
    ];
    expect(matchweekStatus(rows, NOW)).toBeNull();
  });

  it("reports matchweek N complete with the next round's date in MYT", () => {
    // 2026-11-04T18:30Z is 05 Nov 02:30 in Malaysia, so the MYT date is 05 Nov.
    const rows = [
      confirmed(1, 2, 1),
      fx({ round: 2, scheduled_at: "2026-11-04T18:30:00Z" }),
      fx({ round: 2, scheduled_at: "2026-11-06T10:00:00Z" }),
    ];
    expect(matchweekStatus(rows, NOW)).toBe("Matchweek 1 complete · next matches 05 Nov");
  });

  it("advances to the highest consecutive completed round", () => {
    const rows = [
      confirmed(1, 2, 1),
      confirmed(2, 0, 0),
      fx({ round: 3, scheduled_at: "2026-11-10T08:00:00Z" }),
    ];
    expect(matchweekStatus(rows, NOW)).toBe("Matchweek 2 complete · next matches 10 Nov");
  });

  it("drops the date part when the season has no further fixtures", () => {
    expect(matchweekStatus([confirmed(1, 2, 1), confirmed(2, 1, 1)], NOW)).toBe(
      "Matchweek 2 complete",
    );
  });

  it("never prints a pending score", () => {
    const rows = [
      confirmed(1, 2, 1),
      fx({
        round: 2,
        status: "played",
        sheet_status: "pending_confirm",
        home_score: 41,
        away_score: 37,
      }),
      fx({ round: 2, scheduled_at: "2026-11-07T10:00:00Z" }),
    ];
    const out = matchweekStatus(rows, NOW);
    expect(out).toBe("Matchweek 1 complete · next matches 07 Nov");
    expect(out).not.toMatch(/41|37/);
  });

  it("ignores void fixtures when deciding completion", () => {
    const rows = [
      confirmed(1, 2, 1),
      fx({ round: 1, status: "void" }),
      fx({ round: 2, scheduled_at: "2026-11-08T10:00:00Z" }),
    ];
    expect(matchweekStatus(rows, NOW)).toBe("Matchweek 1 complete · next matches 08 Nov");
  });
});
