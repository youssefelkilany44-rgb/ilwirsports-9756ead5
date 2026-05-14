import { describe, it, expect } from "vitest";
import {
  estimateEta,
  shouldFireToast,
  isInQuietHours,
  DEFAULT_TOAST_PREFS,
  MIN_SHIFT_DAYS,
  MAJOR_SHIFT_DAYS,
} from "@/lib/eta-math";

describe("estimateEta — confidence ranges", () => {
  it("returns zeros when the user is already at the target", () => {
    const r = estimateEta(100, 7, 0, [10, 10, 10]);
    expect(r).toEqual({ etaDays: 0, lowDays: 0, highDays: 0, perDay: 0, stddev: 0 });
  });

  it("returns nulls when the user has no recent XP (low XP)", () => {
    const r = estimateEta(0, 14, 500, new Array(14).fill(0));
    expect(r.etaDays).toBeNull();
    expect(r.lowDays).toBeNull();
    expect(r.highDays).toBeNull();
    expect(r.perDay).toBe(0);
  });

  it("returns nulls when pace data is missing (recentDays = 0)", () => {
    const r = estimateEta(120, 0, 500, []);
    expect(r.etaDays).toBeNull();
    expect(r.lowDays).toBeNull();
    expect(r.highDays).toBeNull();
  });

  it("computes a tight window when daily XP is steady", () => {
    const daily = new Array(14).fill(20); // perfectly stable
    const r = estimateEta(20 * 14, 14, 200, daily);
    expect(r.etaDays).toBe(10);
    expect(r.stddev).toBe(0);
    expect(r.lowDays).toBe(r.highDays);
  });

  it("widens the window when day-to-day XP is volatile", () => {
    // Same total, very volatile distribution
    const daily = [80, 0, 0, 80, 0, 0, 80, 0, 0, 80, 0, 0, 0, 0];
    const total = daily.reduce((a, b) => a + b, 0);
    const r = estimateEta(total, 14, 200, daily);
    expect(r.etaDays).not.toBeNull();
    expect(r.highDays! - r.lowDays!).toBeGreaterThan(2);
    expect(r.stddev).toBeGreaterThan(0);
  });

  it("caps ETA at 365 days for tiny pace", () => {
    const r = estimateEta(1, 14, 100_000, [1, ...new Array(13).fill(0)]);
    expect(r.etaDays).toBe(365);
  });
});

describe("isInQuietHours", () => {
  it("handles a wrap-around window (22 → 7)", () => {
    expect(isInQuietHours(23, 22, 7)).toBe(true);
    expect(isInQuietHours(2, 22, 7)).toBe(true);
    expect(isInQuietHours(7, 22, 7)).toBe(false);
    expect(isInQuietHours(12, 22, 7)).toBe(false);
  });
  it("handles a same-day window (13 → 17)", () => {
    expect(isInQuietHours(13, 13, 17)).toBe(true);
    expect(isInQuietHours(16, 13, 17)).toBe(true);
    expect(isInQuietHours(17, 13, 17)).toBe(false);
    expect(isInQuietHours(9, 13, 17)).toBe(false);
  });
  it("returns false when start equals end", () => {
    expect(isInQuietHours(0, 5, 5)).toBe(false);
  });
});

describe("shouldFireToast — gating", () => {
  const noon = new Date();
  noon.setHours(12, 0, 0, 0);

  it("never fires under reduced-motion", () => {
    expect(
      shouldFireToast({
        deltaDays: 10,
        prefs: DEFAULT_TOAST_PREFS,
        reducedMotion: true,
        now: noon,
      }),
    ).toBe(false);
  });

  it("never fires when frequency is off", () => {
    expect(
      shouldFireToast({
        deltaDays: 30,
        prefs: { ...DEFAULT_TOAST_PREFS, frequency: "off" },
        reducedMotion: false,
        now: noon,
      }),
    ).toBe(false);
  });

  it("ignores sub-threshold shifts even on 'all'", () => {
    expect(
      shouldFireToast({
        deltaDays: MIN_SHIFT_DAYS - 1,
        prefs: DEFAULT_TOAST_PREFS,
        reducedMotion: false,
        now: noon,
      }),
    ).toBe(false);
  });

  it("fires for 2d+ shifts on 'all'", () => {
    expect(
      shouldFireToast({
        deltaDays: -MIN_SHIFT_DAYS,
        prefs: DEFAULT_TOAST_PREFS,
        reducedMotion: false,
        now: noon,
      }),
    ).toBe(true);
  });

  it("requires 5d+ shifts on 'major'", () => {
    expect(
      shouldFireToast({
        deltaDays: 3,
        prefs: { ...DEFAULT_TOAST_PREFS, frequency: "major" },
        reducedMotion: false,
        now: noon,
      }),
    ).toBe(false);
    expect(
      shouldFireToast({
        deltaDays: MAJOR_SHIFT_DAYS,
        prefs: { ...DEFAULT_TOAST_PREFS, frequency: "major" },
        reducedMotion: false,
        now: noon,
      }),
    ).toBe(true);
  });

  it("suppresses during quiet hours (wrap-around)", () => {
    const lateNight = new Date();
    lateNight.setHours(23, 30, 0, 0);
    expect(
      shouldFireToast({
        deltaDays: 10,
        prefs: { ...DEFAULT_TOAST_PREFS, quietHoursEnabled: true },
        reducedMotion: false,
        now: lateNight,
      }),
    ).toBe(false);
  });

  it("fires outside quiet hours", () => {
    const morning = new Date();
    morning.setHours(10, 0, 0, 0);
    expect(
      shouldFireToast({
        deltaDays: 10,
        prefs: { ...DEFAULT_TOAST_PREFS, quietHoursEnabled: true },
        reducedMotion: false,
        now: morning,
      }),
    ).toBe(true);
  });
});
