import { describe, expect, it } from "vitest";
import {
  generateSingleElim,
  knockoutWinner,
  seededShuffle,
  type BracketMatch,
  type SeedEntry,
} from "@/lib/tournament-bracket";
import { checkRoster } from "@/lib/team-league";
import { squadLockState } from "@/lib/league-roster";

const entrants = (n: number): SeedEntry[] =>
  Array.from({ length: n }, (_, i) => ({ id: `team-${i + 1}`, name: `Team ${i + 1}` }));

const match: BracketMatch = {
  id: "r1-m1",
  round: 1,
  position: 0,
  home_id: "home-team",
  away_id: "away-team",
  bye: false,
};

describe("wave 1 competition helper invariants", () => {
  it("keeps bracket generation deterministic and seed-sensitive", () => {
    expect(generateSingleElim(entrants(6), { seed: "cup-2026" })).toEqual(
      generateSingleElim(entrants(6), { seed: "cup-2026" }),
    );
    expect(seededShuffle(entrants(8), "seed-a")).not.toEqual(seededShuffle(entrants(8), "seed-b"));
  });

  it("fails closed on invalid advancement inputs", () => {
    expect(knockoutWinner(match, undefined)).toBeNull();
    expect(knockoutWinner(match, { match_id: "r1-m2", home_score: 3, away_score: 1 })).toBeNull();
    expect(knockoutWinner(match, { match_id: match.id, home_score: 2, away_score: 2 })).toBeNull();
    expect(knockoutWinner(match, { match_id: match.id, home_score: -1, away_score: 0 })).toBeNull();
    expect(
      knockoutWinner(
        { ...match, home_id: null },
        { match_id: match.id, home_score: 1, away_score: 0 },
      ),
    ).toBeNull();
  });

  it("rejects a duplicate player before roster persistence", () => {
    const result = checkRoster(
      [
        { user_id: "player-1", display_name: "Player One", eligible: true },
        { user_id: " PLAYER-1 ", display_name: "Player One Again", eligible: true },
      ],
      { min: 1, max: 5 },
    );
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toMatch(/duplicate/i);
  });

  it("locks a squad at the existing two-hour boundary", () => {
    const kickoff = "2026-09-10T12:00:00.000Z";
    const beforeWindow = squadLockState({
      scheduledAt: kickoff,
      lockedAt: null,
      now: new Date("2026-09-10T09:59:59.000Z"),
    });
    const atWindow = squadLockState({
      scheduledAt: kickoff,
      lockedAt: null,
      now: new Date("2026-09-10T10:00:00.000Z"),
    });
    expect(beforeWindow.locked).toBe(false);
    expect(atWindow.locked).toBe(true);
    expect(atWindow.reason).toBe("kickoff_window");
  });
});
