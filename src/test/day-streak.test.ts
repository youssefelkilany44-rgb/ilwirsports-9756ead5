import { describe, it, expect } from "vitest";
import { currentDayStreak } from "@/lib/day-streak";
import { localDateInTz } from "@/lib/prayer-reference";

const KL = "Asia/Kuala_Lumpur";
const has = (set: Set<string>) => (k: string) => set.has(k);

describe("currentDayStreak", () => {
  it("counts today + the run before it", () => {
    const set = new Set(["2026-03-01", "2026-02-28", "2026-02-27"]);
    expect(currentDayStreak("2026-03-01", has(set))).toBe(3);
  });

  it("still counts a run ending yesterday when today isn't logged yet", () => {
    const set = new Set(["2026-02-28", "2026-02-27"]);
    expect(currentDayStreak("2026-03-01", has(set))).toBe(2);
  });

  it("breaks on the first gap", () => {
    const set = new Set(["2026-03-01", "2026-02-27", "2026-02-26"]);
    expect(currentDayStreak("2026-03-01", has(set))).toBe(1);
  });

  it("returns 0 when neither today nor yesterday qualifies", () => {
    const set = new Set(["2026-02-20"]);
    expect(currentDayStreak("2026-03-01", has(set))).toBe(0);
  });

  it("is independent of month/year boundaries", () => {
    const set = new Set(["2026-01-01", "2025-12-31", "2025-12-30"]);
    expect(currentDayStreak("2026-01-01", has(set))).toBe(3);
  });

  it("returns 0 for a malformed anchor", () => {
    expect(currentDayStreak("not-a-date", () => true)).toBe(0);
  });
});

describe("KL day anchor (the bug this streak fix depends on)", () => {
  it("00:30 MYT resolves to the KL calendar day, not the UTC day", () => {
    // 2026-03-01 00:30 MYT === 2026-02-28 16:30 UTC.
    const justAfterKlMidnight = new Date("2026-02-28T16:30:00Z");
    expect(localDateInTz(justAfterKlMidnight, KL)).toBe("2026-03-01");
    expect(justAfterKlMidnight.toISOString().slice(0, 10)).toBe("2026-02-28"); // old UTC anchor
  });

  it("keeps the streak on the KL day for a post-midnight Fajr log", () => {
    // A user logs the last prayer of their day at 00:30 MYT on Mar 1.
    // The prayer_date must be the KL day (Mar 1), and the streak anchored to KL
    // today (Mar 1) counts it — the old UTC anchor would have said Feb 28.
    const klToday = localDateInTz(new Date("2026-02-28T16:30:00Z"), KL);
    const logged = new Set([klToday, "2026-02-28"]);
    expect(currentDayStreak(klToday, has(logged))).toBe(2);
  });
});
