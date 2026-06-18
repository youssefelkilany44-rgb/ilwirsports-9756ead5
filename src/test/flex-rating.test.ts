/**
 * Glicko-1 reference test — asserts updateRating against published expected
 * values from Glickman's worked example (1995).
 *
 * Example: player r=1500, RD=200 plays three opponents in one period:
 *   - vs 1400/30  → WIN
 *   - vs 1550/100 → LOSS
 *   - vs 1700/300 → LOSS
 * Expected per the paper: rating ≈ 1464, RD ≈ 151.
 */
import { describe, it, expect } from "vitest";
import { updateRating, updateHeadToHead } from "../lib/flex-rating";

describe("flex-rating Glicko-1", () => {
  it("matches Glickman's published 3-match example (~1464, RD ~151)", () => {
    const player = { rating: 1500, rd: 200 };
    const updated = updateRating(player, [
      { opponent: { rating: 1400, rd: 30 }, outcome: "win" },
      { opponent: { rating: 1550, rd: 100 }, outcome: "loss" },
      { opponent: { rating: 1700, rd: 300 }, outcome: "loss" },
    ]);
    // Tolerance ±1 to absorb rounding choices.
    expect(updated.rating).toBeGreaterThan(1462);
    expect(updated.rating).toBeLessThan(1466);
    expect(updated.rd).toBeGreaterThan(149);
    expect(updated.rd).toBeLessThan(153);
  });

  it("head-to-head: winner up, loser down, RDs shrink", () => {
    const a = { rating: 1500, rd: 200 };
    const b = { rating: 1550, rd: 180 };
    const { a: na, b: nb } = updateHeadToHead(a, b, "a");
    expect(na.rating).toBeGreaterThan(a.rating);
    expect(nb.rating).toBeLessThan(b.rating);
    expect(na.rd).toBeLessThan(a.rd);
    expect(nb.rd).toBeLessThan(b.rd);
  });

  it("draw nudges ratings toward each other", () => {
    const a = { rating: 1600, rd: 100 };
    const b = { rating: 1400, rd: 100 };
    const updatedA = updateRating(a, [{ opponent: b, outcome: "draw" }]);
    expect(updatedA.rating).toBeLessThan(a.rating); // higher-rated drew lower → goes down
  });
});
