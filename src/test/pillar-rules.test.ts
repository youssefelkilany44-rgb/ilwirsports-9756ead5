import { describe, expect, it } from "vitest";
import { evaluatePillars, streakWeeks } from "@/lib/pillar-rules";

const NOW = Date.parse("2026-12-08T12:00:00Z"); // Tuesday
// one validated day per week for 2 weeks + extras
const days = (n: number) =>
  Array.from({ length: n }, (_, i) => new Date(NOW - i * 3 * 86400_000).toISOString().slice(0, 10));
const base = { stats: { STA: 60, DIS: 65 }, now: NOW, conductBlocked: false, earned: [] as any[] };

describe("pillar rules", () => {
  it("streak weeks counts consecutive weeks", () => {
    expect(streakWeeks(["2026-12-07", "2026-11-30"], NOW)).toBe(2);
    expect(streakWeeks(["2026-11-30"], NOW)).toBe(1); // last week still alive
    expect(streakWeeks(["2026-11-20"], NOW)).toBe(0);
  });
  it("stat alone never unlocks", () => {
    const r = evaluatePillars({ ...base, stats: { STA: 99, DIS: 99 }, validatedDays: [] });
    expect(r.award).toEqual([]);
  });
  it("awards iman bronze at 10 sessions + 2 weeks, one tier at a time", () => {
    const r = evaluatePillars({ ...base, validatedDays: days(26) });
    expect(r.award.filter((a) => a.pillar === "iman")).toEqual([{ pillar: "iman", tier: "bronze" }]);
  });
  it("respects 7 day cooldown", () => {
    const r = evaluatePillars({
      ...base,
      validatedDays: days(60),
      earned: [{ pillar: "iman", tier: "bronze", earned_at: new Date(NOW - 2 * 86400_000).toISOString() }],
    });
    expect(r.award.find((a) => a.pillar === "iman")).toBeUndefined();
  });
  it("respect blocked by conduct", () => {
    const r = evaluatePillars({ ...base, validatedDays: days(26), conductBlocked: true });
    expect(r.award.find((a) => a.pillar === "respect")).toBeUndefined();
  });
  it("leadership gold stays locked; ikhlas disabled", () => {
    const r = evaluatePillars({
      ...base,
      validatedDays: days(80),
      earned: [
        { pillar: "leadership", tier: "bronze", earned_at: "2026-01-01T00:00:00Z" },
        { pillar: "leadership", tier: "silver", earned_at: "2026-01-02T00:00:00Z" },
      ],
    });
    expect(r.award.find((a) => a.pillar === "leadership")).toBeUndefined();
    expect(r.progress.find((p) => p.pillar === ("ikhlas" as any))).toBeUndefined();
  });
});
