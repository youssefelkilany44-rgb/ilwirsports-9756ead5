import { describe, it, expect } from "vitest";
import {
  computeRawScore,
  computeScore,
  classifyTier,
  countTiers,
  type Tier,
} from "@/lib/engagement-score";

describe("engagement-score: computeRawScore", () => {
  it("applies all positive rules additively", () => {
    expect(
      computeRawScore({
        attended: 3, // +30
        tournamentsCaptained: 2, // +10
        clubsJoined: 4, // +12
        reviews: 5, // +10
        activeDays: ["2026-06-01", "2026-06-02", "2026-06-03"], // +3
      }),
    ).toBe(65);
  });

  it("caps active-day bonus at 7 even with more unique days", () => {
    const days = Array.from({ length: 12 }, (_, i) => `2026-06-${String(i + 1).padStart(2, "0")}`);
    expect(computeRawScore({ activeDays: days })).toBe(7);
  });

  it("dedupes same-day activity by ISO date prefix", () => {
    expect(
      computeRawScore({
        activeDays: [
          "2026-06-01T09:00:00Z",
          "2026-06-01T22:30:00Z",
          "2026-06-02T01:00:00Z",
        ],
      }),
    ).toBe(2);
  });

  it("subtracts for no-shows and late cancellations", () => {
    expect(computeRawScore({ noShows: 2, lateCancellations: 3 })).toBe(-35);
  });

  it("can go negative before clamping", () => {
    const raw = computeRawScore({ attended: 1, noShows: 3 }); // 10 - 30 = -20
    expect(raw).toBe(-20);
    expect(computeScore({ attended: 1, noShows: 3 })).toBe(0);
  });

  it("clamps high scores to 100", () => {
    expect(computeScore({ attended: 50 })).toBe(100);
  });
});

describe("engagement-score: classifyTier", () => {
  const now = new Date("2026-06-15T00:00:00Z").getTime();
  const recent = new Date("2026-06-14T00:00:00Z").toISOString();
  const old = new Date("2026-04-01T00:00:00Z").toISOString();

  it("VIP when score >= 80", () => {
    expect(
      classifyTier({
        score: 85,
        noShows: 0,
        lateCancellations: 0,
        createdAt: old,
        lastActive: recent,
        now,
      }),
    ).toBe("VIP");
  });

  it("Dormant when lastActive > 30d, regardless of new", () => {
    expect(
      classifyTier({
        score: 30,
        noShows: 0,
        lateCancellations: 0,
        createdAt: recent,
        lastActive: old,
        now,
      }),
    ).toBe("Dormant");
  });

  it("New when created < 14d ago and active recently", () => {
    expect(
      classifyTier({
        score: 30,
        noShows: 0,
        lateCancellations: 0,
        createdAt: new Date(now - 3 * 86_400_000).toISOString(),
        lastActive: recent,
        now,
      }),
    ).toBe("New");
  });

  it("Churning when noShows + lateCancellations >= 2", () => {
    expect(
      classifyTier({
        score: 40,
        noShows: 1,
        lateCancellations: 1,
        createdAt: old,
        lastActive: recent,
        now,
      }),
    ).toBe("Churning");
  });

  it("Churning when score < 20", () => {
    expect(
      classifyTier({
        score: 10,
        noShows: 0,
        lateCancellations: 0,
        createdAt: old,
        lastActive: recent,
        now,
      }),
    ).toBe("Churning");
  });

  it("Active otherwise", () => {
    expect(
      classifyTier({
        score: 50,
        noShows: 0,
        lateCancellations: 0,
        createdAt: old,
        lastActive: recent,
        now,
      }),
    ).toBe("Active");
  });
});

describe("engagement-score: countTiers", () => {
  it("buckets users by tier with zero defaults", () => {
    const tiers: Tier[] = ["VIP", "VIP", "Active", "Churning", "New", "Dormant", "Dormant"];
    expect(countTiers(tiers.map((tier) => ({ tier })))).toEqual({
      VIP: 2,
      Active: 1,
      Churning: 1,
      New: 1,
      Dormant: 2,
    });
  });

  it("returns zeros for empty input", () => {
    expect(countTiers([])).toEqual({ VIP: 0, Active: 0, Churning: 0, New: 0, Dormant: 0 });
  });
});
