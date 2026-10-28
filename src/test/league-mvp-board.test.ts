/**
 * Spec 024 T032 (FR-038, O-3): the season "most MVP awards" board is read-only. It counts how many
 * matches each player won as decided player of the match. It never counts raw votes.
 *
 * A match's winner is decided from its votes with the same rule the tournament MVP uses
 * (20260510152021: most votes, then the earliest first vote). A tie that the rule cannot break
 * does not happen: the earliest first vote always settles it.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  decideMatchMvp,
  mvpAwardsBoard,
  type MatchMvpResult,
  type MvpVote,
} from "@/lib/leagues/leaders";

const vote = (candidate_user_id: string, created_at: string): MvpVote => ({
  candidate_user_id,
  created_at,
});

describe("decideMatchMvp (per-match decision from votes)", () => {
  it("has no winner when nobody has voted", () => {
    expect(decideMatchMvp([])).toEqual({ winner_user_id: null });
  });

  it("picks the candidate with the most votes", () => {
    const votes = [
      vote("a", "2026-10-20T10:00:00Z"),
      vote("a", "2026-10-20T10:01:00Z"),
      vote("a", "2026-10-20T10:02:00Z"),
      vote("b", "2026-10-20T09:00:00Z"),
    ];
    expect(decideMatchMvp(votes)).toEqual({ winner_user_id: "a" });
  });

  it("breaks an equal vote count by the earliest first vote, as the tournament rule does", () => {
    const votes = [
      vote("b", "2026-10-20T10:00:00Z"),
      vote("b", "2026-10-20T10:05:00Z"),
      vote("a", "2026-10-20T09:00:00Z"),
      vote("a", "2026-10-20T09:30:00Z"),
    ];
    expect(decideMatchMvp(votes)).toEqual({ winner_user_id: "a" });
  });
});

const result = (over: Partial<MatchMvpResult> & { fixture_id: string }): MatchMvpResult => ({
  sheet_status: "confirmed",
  fixture_status: "played",
  winner_user_id: "a",
  winner_name: "Aisyah",
  ...over,
});

describe("mvpAwardsBoard (T032)", () => {
  it("has an empty board when no match has a decided winner", () => {
    expect(mvpAwardsBoard([])).toEqual([]);
    expect(
      mvpAwardsBoard([result({ fixture_id: "f1", winner_user_id: null, winner_name: null })]),
    ).toEqual([]);
  });

  it("counts one award per decided match", () => {
    const board = mvpAwardsBoard([
      result({ fixture_id: "f1" }),
      result({ fixture_id: "f2" }),
      result({ fixture_id: "f3", winner_user_id: "b", winner_name: "Bella" }),
    ]);
    expect(board).toEqual([
      { user_id: "a", name: "Aisyah", count: 2, rank: 1 },
      { user_id: "b", name: "Bella", count: 1, rank: 2 },
    ]);
  });

  it("counts a match once, even when the same fixture appears twice", () => {
    const board = mvpAwardsBoard([result({ fixture_id: "f1" }), result({ fixture_id: "f1" })]);
    expect(board).toEqual([{ user_id: "a", name: "Aisyah", count: 1, rank: 1 }]);
  });

  it("ignores a match whose sheet is not confirmed or whose fixture is void", () => {
    const board = mvpAwardsBoard([
      result({ fixture_id: "f1", sheet_status: "pending_confirm" }),
      result({ fixture_id: "f2", sheet_status: "disputed" }),
      result({ fixture_id: "f3", fixture_status: "void" }),
    ]);
    expect(board).toEqual([]);
  });

  it("treats a legacy NULL sheet as confirmed, as the standings gate does", () => {
    const board = mvpAwardsBoard([result({ fixture_id: "f1", sheet_status: null })]);
    expect(board).toEqual([{ user_id: "a", name: "Aisyah", count: 1, rank: 1 }]);
  });

  it("shares equal-rank ties", () => {
    const board = mvpAwardsBoard([
      result({ fixture_id: "f1", winner_user_id: "a", winner_name: "A" }),
      result({ fixture_id: "f2", winner_user_id: "a", winner_name: "A" }),
      result({ fixture_id: "f3", winner_user_id: "b", winner_name: "B" }),
      result({ fixture_id: "f4", winner_user_id: "b", winner_name: "B" }),
      result({ fixture_id: "f5", winner_user_id: "c", winner_name: "C" }),
    ]);
    expect(board.map((r) => [r.name, r.count, r.rank])).toEqual([
      ["A", 2, 1],
      ["B", 2, 1],
      ["C", 1, 3],
    ]);
  });

  it("derives awards from decided results, so five votes in one match are one award", () => {
    const votes = [
      vote("a", "2026-10-20T10:00:00Z"),
      vote("a", "2026-10-20T10:01:00Z"),
      vote("a", "2026-10-20T10:02:00Z"),
      vote("a", "2026-10-20T10:03:00Z"),
      vote("a", "2026-10-20T10:04:00Z"),
    ];
    const winner = decideMatchMvp(votes).winner_user_id;
    const board = mvpAwardsBoard([result({ fixture_id: "f1", winner_user_id: winner })]);
    expect(board).toEqual([{ user_id: "a", name: "Aisyah", count: 1, rank: 1 }]);
  });
});

describe("the public MVP tab reads the derived board (FR-038)", () => {
  it("uses mvpAwardsBoard and never the raw vote server function", () => {
    const src = readFileSync("src/routes/leagues.$leagueId.tsx", "utf8");
    const start = src.indexOf("function SeasonMvpTab");
    const end = src.indexOf("function ScoringSheet");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const tab = src.slice(start, end);
    expect(tab).toContain("mvpAwardsBoard");
    expect(tab).not.toContain("getSeasonMvps");
  });
});
