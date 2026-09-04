import { describe, it, expect } from "vitest";
import {
  calculateStreakMechanic,
  todayInTz,
  addDays,
  DEFAULT_APP_TIMEZONE,
} from "@/lib/streak-mechanic";

describe("P2 S-Z06..S-Z08: user_streaks mechanics & calculations", () => {
  const fixedNow = new Date("2026-09-05T14:30:00+08:00");
  const today = todayInTz(DEFAULT_APP_TIMEZONE, fixedNow); // "2026-09-05"
  const yesterday = addDays(today, -1); // "2026-09-04"
  const twoDaysAgo = addDays(today, -2); // "2026-09-03"

  it("Active today: secures streak for today, expires tomorrow midnight with >24h remaining", () => {
    const res = calculateStreakMechanic({
      current_days: 7,
      longest_days: 12,
      last_active_date: today,
      freezes_available: 1,
      tier: "free",
      timezone: DEFAULT_APP_TIMEZONE,
      now: fixedNow,
    });

    expect(res.is_active_today).toBe(true);
    expect(res.streak_status).toBe("active_today");
    expect(res.current_days).toBe(7);
    expect(res.longest_days).toBe(12);
    expect(res.freeze_cap).toBe(1);
    expect(res.has_freeze_protection).toBe(true);
    // Fixed now is 14:30 on 2026-09-05. Tomorrow midnight is 2026-09-06 23:59:59.999 => ~33.5 hours remaining.
    expect(res.hours_remaining).toBeGreaterThanOrEqual(33);
    expect(res.what_breaks_it).toContain("Streak is secured for today");
    expect(res.what_protects_it).toContain("Protected");
  });

  it("Active yesterday: streak is at risk today, expires tonight midnight with <=24h remaining", () => {
    const res = calculateStreakMechanic({
      current_days: 5,
      longest_days: 5,
      last_active_date: yesterday,
      freezes_available: 0,
      tier: "free",
      timezone: DEFAULT_APP_TIMEZONE,
      now: fixedNow,
    });

    expect(res.is_active_today).toBe(false);
    expect(res.streak_status).toBe("at_risk");
    expect(res.current_days).toBe(5);
    expect(res.has_freeze_protection).toBe(false);
    // From 14:30 to 23:59:59 is 9 hours remaining
    expect(res.hours_remaining).toBe(9);
    expect(res.minutes_remaining).toBe(29);
    expect(res.what_breaks_it).toContain("CRITICAL: Your 5-day streak breaks");
    expect(res.what_protects_it).toContain("No freeze protection remaining");
  });

  it("Pro tier carries up to 2 invisible streak freezes (perk streak.freezes2)", () => {
    const freeRes = calculateStreakMechanic({
      current_days: 3,
      longest_days: 3,
      last_active_date: today,
      tier: "free",
      timezone: DEFAULT_APP_TIMEZONE,
      now: fixedNow,
    });
    expect(freeRes.freeze_cap).toBe(1);

    const proRes = calculateStreakMechanic({
      current_days: 3,
      longest_days: 3,
      last_active_date: today,
      tier: "pro",
      timezone: DEFAULT_APP_TIMEZONE,
      now: fixedNow,
    });
    expect(proRes.freeze_cap).toBe(2);
    expect(proRes.freezes_available).toBe(2);

    const plusRes = calculateStreakMechanic({
      current_days: 3,
      longest_days: 3,
      last_active_date: today,
      tier: "plus",
      timezone: DEFAULT_APP_TIMEZONE,
      now: fixedNow,
    });
    expect(plusRes.freeze_cap).toBe(2);
  });

  it("Active yesterday with freeze available: informs user freeze will automatically protect at midnight", () => {
    const res = calculateStreakMechanic({
      current_days: 10,
      longest_days: 15,
      last_active_date: yesterday,
      freezes_available: 2,
      tier: "pro",
      timezone: DEFAULT_APP_TIMEZONE,
      now: fixedNow,
    });

    expect(res.streak_status).toBe("at_risk");
    expect(res.has_freeze_protection).toBe(true);
    expect(res.what_breaks_it).toContain("1 of your 2 freezes will automatically apply");
    expect(res.what_protects_it).toContain("Shield active: 1 freeze will deploy automatically");
  });

  it("2-day gap with freezes available: enters grace buffer expiring today", () => {
    const res = calculateStreakMechanic({
      current_days: 4,
      longest_days: 8,
      last_active_date: twoDaysAgo,
      freezes_available: 1,
      tier: "pro",
      timezone: DEFAULT_APP_TIMEZONE,
      now: fixedNow,
    });

    expect(res.streak_status).toBe("at_risk");
    expect(res.what_breaks_it).toContain("48h freeze grace expiring");
  });

  it("Inactive user with 0 days: reports inactive status and guidance on igniting streak", () => {
    const res = calculateStreakMechanic({
      current_days: 0,
      longest_days: 0,
      last_active_date: null,
      tier: "free",
      now: fixedNow,
    });

    expect(res.streak_status).toBe("inactive");
    expect(res.current_days).toBe(0);
    expect(res.hours_remaining).toBe(0);
    expect(res.what_breaks_it).toContain("Attend or host a session each calendar day");
  });

  it("Broken streak: inactive for 3+ days resets current_days to 0 while preserving longest_days", () => {
    const res = calculateStreakMechanic({
      current_days: 14,
      longest_days: 20,
      last_active_date: addDays(today, -5),
      freezes_available: 0,
      tier: "free",
      now: fixedNow,
    });

    expect(res.streak_status).toBe("broken");
    expect(res.current_days).toBe(0);
    expect(res.longest_days).toBe(20);
    expect(res.is_active_today).toBe(false);
  });

  it("NEGATIVE CONTROL: Expired streak (5 days inactive, 0 freezes) NEVER reports active_today or at_risk", () => {
    const res = calculateStreakMechanic({
      current_days: 25,
      longest_days: 30,
      last_active_date: addDays(today, -5),
      freezes_available: 0,
      tier: "free",
      now: fixedNow,
    });

    expect(res.streak_status).not.toBe("active_today");
    expect(res.streak_status).not.toBe("at_risk");
    expect(res.is_active_today).toBe(false);
    expect(res.current_days).toBe(0);
  });

  it("NEGATIVE CONTROL: Negative input numbers are clamped and free tier cannot exceed freeze cap of 1", () => {
    const res = calculateStreakMechanic({
      current_days: -5,
      longest_days: -10,
      freezes_available: 99,
      tier: "free",
      last_active_date: null,
      now: fixedNow,
    });

    expect(res.current_days).toBe(0);
    expect(res.longest_days).toBe(0);
    expect(res.freeze_cap).toBe(1);
    expect(res.freezes_available).toBe(1); // clamped to free cap of 1
  });
});
