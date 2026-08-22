import { describe, it, expect } from "vitest";
import { isInQuietHours, minutesOfDayInTz, QUIET_HOURS_TZ } from "@/lib/quiet-hours";

/**
 * Recipients set quiet hours in their LOCAL (KL) wall clock. The dispatcher runs
 * server-side (UTC in prod), so a UTC "now" compared against a KL window
 * inverted the feature. These tests pin KL-local evaluation and midnight wrap.
 */
describe("minutesOfDayInTz", () => {
  it("reads the instant's minutes-of-day in the target zone (UTC+8)", () => {
    // 15:30Z == 23:30 MYT == 23*60+30 = 1410
    expect(minutesOfDayInTz(new Date("2026-08-01T15:30:00Z"), QUIET_HOURS_TZ)).toBe(1410);
  });
});

describe("isInQuietHours (KL-local)", () => {
  it("returns false when either bound is missing", () => {
    expect(isInQuietHours(null, "07:00", new Date("2026-08-01T18:00:00Z"))).toBe(false);
    expect(isInQuietHours("22:00", null, new Date("2026-08-01T18:00:00Z"))).toBe(false);
  });

  it("treats a midnight-wrapping window (22:00→07:00) as quiet at 23:30 MYT", () => {
    // 15:30Z == 23:30 MYT — inside 22:00→07:00. Old UTC code saw 15:30 → NOT quiet.
    expect(isInQuietHours("22:00", "07:00", new Date("2026-08-01T15:30:00Z"))).toBe(true);
  });

  it("is NOT quiet at 10:00 MYT for a 22:00→07:00 window", () => {
    // 02:00Z == 10:00 MYT — daytime. Old UTC code saw 02:00 → wrongly quiet.
    expect(isInQuietHours("22:00", "07:00", new Date("2026-08-01T02:00:00Z"))).toBe(false);
  });

  it("handles a same-day window (13:00→15:00) correctly", () => {
    // 06:00Z == 14:00 MYT — inside.
    expect(isInQuietHours("13:00", "15:00", new Date("2026-08-01T06:00:00Z"))).toBe(true);
    // 08:00Z == 16:00 MYT — outside.
    expect(isInQuietHours("13:00", "15:00", new Date("2026-08-01T08:00:00Z"))).toBe(false);
  });

  it("returns false for a zero-width window (start == end)", () => {
    expect(isInQuietHours("07:00", "07:00", new Date("2026-08-01T15:30:00Z"))).toBe(false);
  });
});
