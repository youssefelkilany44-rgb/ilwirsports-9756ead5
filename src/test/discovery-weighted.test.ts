import { describe, it, expect } from "vitest";
import { scoreWeighted } from "@/lib/discovery-rails.functions";

const NOW = new Date("2026-06-10T00:00:00Z");

describe("scoreWeighted (70% activity, 30% recency)", () => {
  it("returns 0 when no activity and no recency", () => {
    expect(scoreWeighted(0, 0, null, NOW)).toBe(0);
  });

  it("max activity + same-day recency returns 1", () => {
    expect(scoreWeighted(10, 10, NOW.toISOString(), NOW)).toBeCloseTo(1, 6);
  });

  it("max activity + 30+ day old activity returns 0.7", () => {
    const old = new Date(NOW.getTime() - 60 * 86400_000).toISOString();
    expect(scoreWeighted(10, 10, old, NOW)).toBeCloseTo(0.7, 6);
  });

  it("zero activity + same-day recency returns 0.3", () => {
    expect(scoreWeighted(0, 10, NOW.toISOString(), NOW)).toBeCloseTo(0.3, 6);
  });

  it("ranks higher activity above stale-but-active", () => {
    const stale = new Date(NOW.getTime() - 20 * 86400_000).toISOString();
    const fresh = new Date(NOW.getTime() - 1 * 86400_000).toISOString();
    const a = scoreWeighted(8, 10, fresh, NOW); // 0.56 + 0.29 = 0.85
    const b = scoreWeighted(5, 10, stale, NOW); // 0.35 + 0.10 = 0.45
    expect(a).toBeGreaterThan(b);
    expect(a).toBeCloseTo(0.85, 2);
    expect(b).toBeCloseTo(0.45, 2);
  });
});
