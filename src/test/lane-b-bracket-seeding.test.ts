/**
 * LANE B — bracket seeding and seed allocation.
 *
 * These two functions shipped without coverage. They are not cosmetic:
 *
 *  - `seededRoundOneSlots` decides the shape of the draw. Pairing sequentially
 *    (1v2, 3v4) hands the bye to the WORST seed and makes the top two seeds
 *    eliminate each other in round one — the opposite of what a seed promises.
 *  - `nextSeed` decides the number a newly registered team receives. Deriving it
 *    from `teams.length` reuses a number the moment a pre-bracket withdrawal
 *    deletes a row, after which two teams render the same "#N" and the draw
 *    order between them is decided by nothing.
 */
import { describe, it, expect } from "vitest";
import { nextSeed, seededRoundOneSlots } from "@/lib/tournament-bracket";

const adjacentPairs = (slots: number[]): Array<[number, number]> => {
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < slots.length; i += 2) pairs.push([slots[i], slots[i + 1]]);
  return pairs;
};

describe("seededRoundOneSlots — standard knockout seeding", () => {
  it("returns the canonical draw for 8 seeds", () => {
    // 1v8, 4v5, 2v7, 3v6.
    expect(seededRoundOneSlots(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it("returns the canonical draw for 4 and 16 seeds", () => {
    expect(seededRoundOneSlots(4)).toEqual([1, 4, 2, 3]);
    expect(seededRoundOneSlots(16)).toEqual([
      1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11,
    ]);
  });

  it("handles the degenerate sizes without throwing", () => {
    expect(seededRoundOneSlots(2)).toEqual([1, 2]);
    expect(seededRoundOneSlots(1)).toEqual([1]);
    expect(seededRoundOneSlots(0)).toEqual([1]);
  });

  it.each([2, 4, 8, 16, 32])("is a permutation of 1..%i", (size) => {
    const slots = seededRoundOneSlots(size);
    expect(slots).toHaveLength(size);
    expect([...slots].sort((a, b) => a - b)).toEqual(
      Array.from({ length: size }, (_, i) => i + 1),
    );
  });

  it.each([4, 8, 16, 32])(
    "pairs every seed with its mirror: each tie sums to size+1 (%i)",
    (size) => {
      // 1v8, 4v5, 2v7, 3v6 all sum to 9 for size 8 — the invariant that makes
      // the top seed meet the bottom seed and the draw stay balanced.
      for (const [x, y] of adjacentPairs(seededRoundOneSlots(size))) {
        expect(x + y).toBe(size + 1);
      }
    },
  );

  it.each([4, 8, 16, 32])("keeps the top two seeds in opposite halves (%i)", (size) => {
    const slots = seededRoundOneSlots(size);
    const half = size / 2;
    const firstHalf = slots.slice(0, half);
    const secondHalf = slots.slice(half);
    // Otherwise the #1 and #2 seeds meet before the final.
    expect(firstHalf).toContain(1);
    expect(secondHalf).toContain(2);
  });

  it("does not pair sequentially — the regression this replaced", () => {
    // Sequential fill would produce 1v2 in round one.
    const slots = seededRoundOneSlots(8);
    expect(adjacentPairs(slots)[0]).toEqual([1, 8]);
    expect(slots[1]).not.toBe(2);
  });

  it("gives the bye to the top seed, not the worst", () => {
    // A 5-team draw is bracket size 8; slots 6, 7 and 8 are the byes. With the
    // mirror pairing, seed 1's opponent slot is 8 — a bye — so seeds 1, 2 and 3
    // advance and 4v5 plays. Sequential fill would have byed the worst seeds.
    const slots = seededRoundOneSlots(8);
    const seed1Opponent = slots[1];
    expect(seed1Opponent).toBeGreaterThan(5);
  });
});

describe("nextSeed — registration seed allocation", () => {
  it("starts at 1 for an empty field", () => {
    expect(nextSeed([])).toBe(1);
  });

  it("is one past the highest assigned seed", () => {
    expect(nextSeed([1, 2, 3])).toBe(4);
    expect(nextSeed([3, 1, 2])).toBe(4);
    expect(nextSeed([7])).toBe(8);
  });

  it("does NOT reuse a number after a withdrawal deletes a row", () => {
    // This is the bug the function exists to prevent: `teams.length + 1` would
    // answer 3 here, colliding with the existing seed 3.
    expect(nextSeed([1, 3])).toBe(4);
    expect(nextSeed([2, 5])).toBe(6);
    expect(nextSeed([1, 2, 4, 5])).toBe(6);
  });

  it("ignores null, undefined, non-finite and non-positive values", () => {
    expect(nextSeed([null, undefined])).toBe(1);
    expect(nextSeed([0, null, 1])).toBe(2);
    expect(nextSeed([Number.NaN, Number.POSITIVE_INFINITY])).toBe(1);
    expect(nextSeed([-5])).toBe(1);
  });

  it("coerces numeric strings, as Postgres ints arrive as strings over the wire", () => {
    expect(nextSeed(["3" as unknown as number])).toBe(4);
  });
});
