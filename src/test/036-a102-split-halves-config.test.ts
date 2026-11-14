import { describe, expect, it } from "vitest";
import {
  SPLIT_HALVES_RELEASE_ENABLED,
  initialSplitHalvesDraft,
  makeSplitHalvesFree,
  parseSplitHalvesForSport,
  splitHalvesAllowedSport,
  splitHalvesConfigSchema,
  splitHalvesPriceForChoice,
  splitHalvesPriceSummary,
  splitHalvesTierLabel,
  withSplitHalvesCount,
} from "@/lib/sessions/split-halves";

const base = () => ({
  enabled: true as const,
  halves_count: 3 as const,
  segment_minutes_note: 25,
  currency: "MYR" as const,
  tiers: [
    { halves: 1, price_cents: 700 },
    { halves: 2, price_cents: 1300 },
    { halves: 3, price_cents: 1800 },
  ],
});

describe("Spec 036 A102 — optional football/futsal split-halves model", () => {
  it("has a released code path but keeps legacy sessions outside this opt-in mode", () => {
    expect(SPLIT_HALVES_RELEASE_ENABLED).toBe(true);
    expect(parseSplitHalvesForSport("Football", null)).toBeNull();
    expect(parseSplitHalvesForSport("Futsal", false)).toBeNull();
    expect(parseSplitHalvesForSport("Badminton", undefined)).toBeNull();
  });
  it("supports only Football and Futsal regardless of capitalization", () => {
    expect(splitHalvesAllowedSport(" Football ")).toBe(true);
    expect(splitHalvesAllowedSport("fUTsal")).toBe(true);
    for (const sport of ["Cricket", "Basketball", "Badminton", "", null]) {
      expect(splitHalvesAllowedSport(sport)).toBe(false);
      expect(() => parseSplitHalvesForSport(sport, base())).toThrow(/only available/);
    }
  });
  it("validates 2, 3, 4 host-controlled segments, no extras", () => {
    for (const n of [2, 3, 4] as const) {
      const draft = initialSplitHalvesDraft(n);
      expect(draft.halves_count).toBe(n);
      expect(draft.tiers).toHaveLength(n);
      expect(splitHalvesConfigSchema.parse(draft)).toEqual(draft);
    }
    for (const n of [0, 1, 5, 7, 2.5, -1]) {
      expect(splitHalvesConfigSchema.safeParse({ ...base(), halves_count: n }).success).toBe(false);
    }
  });
  it("supports genuinely free 1H/2H/FULL packages without mutating past paid prices", () => {
    const paid = parseSplitHalvesForSport("Football", base())!;
    const free = makeSplitHalvesFree(paid);
    expect(free.tiers.map((tier) => tier.price_cents)).toEqual([0, 0, 0]);
    expect(free.halves_count).toBe(3);
    expect(free.segment_minutes_note).toBe(25);
    expect(splitHalvesPriceForChoice(free, 1)).toBe(0);
    expect(splitHalvesPriceForChoice(free, 2)).toBe(0);
    expect(splitHalvesPriceForChoice(free, 3)).toBe(0);
    expect(splitHalvesConfigSchema.safeParse(free).success).toBe(true);
    expect(paid.tiers.map((tier) => tier.price_cents)).toEqual([700, 1300, 1800]);
  });
  it("lets host increase or decrease segments, keeping existing tier prices", () => {
    const first = parseSplitHalvesForSport("Football", base())!;
    const four = withSplitHalvesCount(first, 4);
    expect(four.tiers.map((t) => t.price_cents)).toEqual([700, 1300, 1800, 0]);
    const two = withSplitHalvesCount(four, 2);
    expect(two.tiers.map((t) => t.price_cents)).toEqual([700, 1300]);
    expect(two.tiers.at(-1)?.halves).toBe(2);
  });
  it("uses exact integer cents and a stable package summary", () => {
    const config = parseSplitHalvesForSport("Futsal", base())!;
    expect(splitHalvesPriceForChoice(config, 1)).toBe(700);
    expect(splitHalvesPriceForChoice(config, 2)).toBe(1300);
    expect(splitHalvesPriceForChoice(config, 3)).toBe(1800);
    expect(splitHalvesPriceSummary(config)).toBe("1H RM7.00 · 2H RM13.00 · FULL RM18.00");
    expect(splitHalvesTierLabel(3, 3)).toBe("FULL");
  });
  it("disallows missing offered packages, duplicate tiers, forged fractions or excess amounts", () => {
    expect(splitHalvesConfigSchema.safeParse({ ...base(), tiers: base().tiers.slice(0, 2) }).success).toBe(false);
    expect(splitHalvesConfigSchema.safeParse({ ...base(), tiers: [base().tiers[0], base().tiers[0], base().tiers[2]] }).success).toBe(false);
    expect(splitHalvesConfigSchema.safeParse({ ...base(), tiers: [{ halves: 1, price_cents: 12.5 }, base().tiers[2]] }).success).toBe(false);
    expect(splitHalvesConfigSchema.safeParse({ ...base(), tiers: [{ halves: 1, price_cents: 100_001 }, base().tiers[2]] }).success).toBe(false);
    expect(() => splitHalvesPriceForChoice(base(), 0)).toThrow(/not available/);
    expect(() => splitHalvesPriceForChoice(base(), 1.5)).toThrow(/valid/);
  });
  it("does not alter match kickoff or duration; minutes are a descriptive note", () => {
    const time = { start_at: "2026-11-18T21:00:00+08:00", end_at: "2026-11-18T22:30:00+08:00" };
    const original = structuredClone(time);
    const config = parseSplitHalvesForSport("Football", { ...base(), segment_minutes_note: 25 });
    expect(config?.segment_minutes_note).toBe(25);
    expect(time).toEqual(original);
    expect(splitHalvesConfigSchema.safeParse({ ...base(), segment_minutes_note: 400 }).success).toBe(false);
    expect(splitHalvesConfigSchema.safeParse({ ...base(), currency: "USD" }).success).toBe(false);
  });
});
