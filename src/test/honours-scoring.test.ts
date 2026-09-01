import { describe, it, expect } from "vitest";
import { honoursForResult, totalHonoursDelta } from "@/lib/scoring/honours";

describe("honoursForResult scoring (Contract C2)", () => {
  it("calculates win scoring: 5 points + 1 per game won", () => {
    const res = honoursForResult({ outcome: "win", gamesWon: 6 });
    expect(res).toEqual([
      { delta: 5, reason: "flex_match_win" },
      { delta: 6, reason: "flex_game_bonus" },
    ]);
    expect(totalHonoursDelta(res)).toBe(11);
  });

  it("calculates stb_loss scoring: 3 points + 1 per game won", () => {
    const res = honoursForResult({ outcome: "stb_loss", gamesWon: 4 });
    expect(res).toEqual([
      { delta: 3, reason: "flex_match_stb_loss" },
      { delta: 4, reason: "flex_game_bonus" },
    ]);
    expect(totalHonoursDelta(res)).toBe(7);
  });

  it("calculates normal loss scoring: 0 match points + 1 per game won", () => {
    const res = honoursForResult({ outcome: "loss", gamesWon: 2 });
    expect(res).toEqual([
      { delta: 2, reason: "flex_game_bonus" },
    ]);
    expect(totalHonoursDelta(res)).toBe(2);
  });

  it("calculates 0 games won loss with zero deltas", () => {
    const res = honoursForResult({ outcome: "loss", gamesWon: 0 });
    expect(res).toEqual([]);
    expect(totalHonoursDelta(res)).toBe(0);
  });
});
