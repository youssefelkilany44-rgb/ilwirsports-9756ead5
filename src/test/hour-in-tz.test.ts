import { describe, it, expect } from "vitest";
import { hourInTz, weekdayInTz } from "@/lib/prayer-reference";

const KL = "Asia/Kuala_Lumpur"; // UTC+8, no DST

/**
 * hourInTz underpins the night-owl / dawn-breaker achievement windows. The old
 * getUTCHours() read put a Malaysian dawn (Fajr ~06:00 MYT) at 22:00 UTC the
 * previous day — so deen_dawn_breaker never unlocked for real Fajr sessions.
 * These lock the local-hour conversion for the app's canonical timezone.
 */
describe("hourInTz", () => {
  it("reads a Malaysian 06:00 dawn session as local hour 6, not UTC 22", () => {
    // 2026-03-01 06:00 MYT === 2026-02-28 22:00 UTC
    const d = new Date("2026-02-28T22:00:00Z");
    expect(hourInTz(d, KL)).toBe(6);
    expect(d.getUTCHours()).toBe(22); // the buggy value the old code used
  });

  it("reads a 22:00 MYT night-owl session as local hour 22", () => {
    // 2026-03-01 22:00 MYT === 2026-03-01 14:00 UTC
    const d = new Date("2026-03-01T14:00:00Z");
    expect(hourInTz(d, KL)).toBe(22);
  });

  it("wraps local midnight to 0 (h23 cycle), not 24", () => {
    // 2026-03-01 00:00 MYT === 2026-02-28 16:00 UTC
    const d = new Date("2026-02-28T16:00:00Z");
    expect(hourInTz(d, KL)).toBe(0);
  });

  it("matches UTC when the zone is UTC", () => {
    const d = new Date("2026-03-01T09:00:00Z");
    expect(hourInTz(d, "UTC")).toBe(9);
  });

  it("honours a different offset zone (Istanbul, UTC+3)", () => {
    // 09:00 UTC === 12:00 in Europe/Istanbul
    const d = new Date("2026-03-01T09:00:00Z");
    expect(hourInTz(d, "Europe/Istanbul")).toBe(12);
  });
});

describe("weekdayInTz", () => {
  it("counts a Sunday 01:00 MYT session as Sunday (0), not Saturday UTC", () => {
    // 2026-03-01 is a Sunday. 01:00 MYT === 2026-02-28 17:00 UTC (Saturday).
    const d = new Date("2026-02-28T17:00:00Z");
    expect(weekdayInTz(d, KL)).toBe(0); // Sunday locally
    expect(d.getUTCDay()).toBe(6); // Saturday in UTC — the old bug
  });

  it("keeps a Saturday afternoon session on Saturday (6)", () => {
    // 2026-02-28 15:00 MYT === 07:00 UTC, both Saturday.
    const d = new Date("2026-02-28T07:00:00Z");
    expect(weekdayInTz(d, KL)).toBe(6);
  });

  it("returns a Wednesday midday as 3", () => {
    // 2026-03-04 is a Wednesday.
    const d = new Date("2026-03-04T04:00:00Z"); // noon MYT
    expect(weekdayInTz(d, KL)).toBe(3);
  });
});
