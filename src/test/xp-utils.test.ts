import { describe, it, expect } from "vitest";
import { levelFromXp, __xpInternals } from "@/lib/xp-utils";

// Cumulative XP needed to reach level N from 0 XP.
function totalForLevel(target: number): number {
  let acc = 0;
  for (let lvl = 1; lvl < target; lvl++) acc += __xpInternals.costForLevel(lvl);
  return acc;
}

describe("levelFromXp piecewise curve", () => {
  it("L2 boundary is exactly 200 XP (unchanged)", () => {
    expect(totalForLevel(2)).toBe(200);
    expect(levelFromXp(199).level).toBe(1);
    expect(levelFromXp(200).level).toBe(2);
  });

  it("L10 total matches historical compounded curve", () => {
    // Historical sequential-round costs for L1..L9:
    // 200, 250, 313, 391, 489, 611, 764, 955, 1194 → 5167
    expect(totalForLevel(10)).toBe(5167);
    expect(levelFromXp(5167).level).toBe(10);
    expect(levelFromXp(5166).level).toBe(9);
  });

  it("L20 = L10_total + 14,000 (flat 1,400 × 10)", () => {
    const l10 = totalForLevel(10);
    expect(totalForLevel(20)).toBe(l10 + 14_000);
    expect(levelFromXp(l10 + 14_000).level).toBe(20);
    expect(levelFromXp(l10 + 13_999).level).toBe(19);
  });

  it("L20+ uses flat 2,200 XP/level", () => {
    const l20 = totalForLevel(20);
    expect(__xpInternals.costForLevel(20)).toBe(2_200);
    expect(__xpInternals.costForLevel(25)).toBe(2_200);
    expect(levelFromXp(l20 + 2_200).level).toBe(21);
    expect(levelFromXp(l20 + 4_400).level).toBe(22);
  });

  it("is monotonically non-decreasing in xp", () => {
    let prev = 0;
    for (let xp = 0; xp <= 60_000; xp += 137) {
      const { level } = levelFromXp(xp);
      expect(level).toBeGreaterThanOrEqual(prev);
      prev = level;
    }
  });

  it("xpIntoLevel and xpForNext are consistent at the boundary", () => {
    const { level, xpIntoLevel, xpForNext } = levelFromXp(200);
    expect(level).toBe(2);
    expect(xpIntoLevel).toBe(0);
    expect(xpForNext).toBe(__xpInternals.costForLevel(2));
  });

  it("xpIntoLevel reflects progress mid-level", () => {
    const l10 = totalForLevel(10);
    const r = levelFromXp(l10 + 500);
    expect(r.level).toBe(10);
    expect(r.xpIntoLevel).toBe(500);
    expect(r.xpForNext).toBe(1_400);
  });

  it("clamps negative and non-integer xp safely", () => {
    expect(levelFromXp(-50).level).toBe(1);
    expect(levelFromXp(Number.NaN).level).toBe(1);
    expect(levelFromXp(200.9).level).toBe(2);
  });
});
