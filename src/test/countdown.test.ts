import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { computeCountdown, formatCountdown, SOON_MS } from "@/lib/countdown";

// These tests cover the *core invariant* the rewards page relies on:
// reward countdowns are computed against absolute UTC instants and must
// stay correct regardless of the user's local timezone or DST shifts.
//
// JavaScript Date arithmetic on ISO timestamps is timezone-agnostic, but a
// regression that reintroduces local-time math (e.g. Date.parse on a naive
// string, or composing Date.UTC from local fields) would break here.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function withTZ<T>(tz: string, fn: () => T): T {
  const original = process.env.TZ;
  process.env.TZ = tz;
  try { return fn(); } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
}

describe("formatCountdown", () => {
  it("returns 0d 0h 0m at or below zero", () => {
    expect(formatCountdown(0)).toBe("0d 0h 0m");
    expect(formatCountdown(-5_000)).toBe("0d 0h 0m");
  });
  it("shows days, hours, and minutes when more than a day", () => {
    expect(formatCountdown(2 * DAY + 3 * HOUR + 15 * 60_000)).toBe("2d 3h 15m");
  });
  it("shows hours and minutes when under a day", () => {
    expect(formatCountdown(5 * HOUR + 7 * 60_000)).toBe("5h 7m");
  });
  it("shows only minutes when under an hour", () => {
    expect(formatCountdown(42 * 60_000)).toBe("42m");
  });
});

describe("computeCountdown — timezone & DST invariance", () => {
  const expiresAt = "2026-06-01T12:00:00.000Z"; // fixed UTC instant
  const nowMs = Date.UTC(2026, 4, 30, 12, 0, 0); // 2 days before, in UTC

  it.each([
    "UTC",
    "Asia/Kuala_Lumpur",      // UTC+8 (no DST)
    "America/New_York",       // observes DST
    "Europe/London",          // observes DST
    "Australia/Sydney",       // observes DST in opposite direction
    "Pacific/Kiritimati",     // UTC+14
    "Pacific/Pago_Pago",      // UTC-11
  ])("returns identical msLeft regardless of host TZ (%s)", (tz) => {
    const result = withTZ(tz, () => computeCountdown(expiresAt, nowMs));
    expect(result.msLeft).toBe(2 * DAY);
    expect(result.expired).toBe(false);
    expect(result.expiringSoon).toBe(true);
  });

  it("crosses an EU spring-forward boundary without losing or gaining an hour", () => {
    // 2026 EU spring-forward: 29 Mar 2026, 01:00 UTC -> 02:00 BST.
    // Pick a window that straddles it. msLeft must equal the literal UTC delta.
    const before = Date.UTC(2026, 2, 28, 12, 0, 0);
    const after = "2026-03-30T12:00:00.000Z";
    const expectedMs = Date.parse(after) - before; // exactly 2 calendar days in UTC ms

    for (const tz of ["UTC", "Europe/London", "Europe/Berlin", "America/New_York"]) {
      const r = withTZ(tz, () => computeCountdown(after, before));
      expect(r.msLeft).toBe(expectedMs);
      expect(r.expired).toBe(false);
    }
  });

  it("crosses a US fall-back boundary without losing or gaining an hour", () => {
    // 2026 US DST end: 1 Nov 2026, 02:00 EDT -> 01:00 EST (06:00 UTC).
    const before = Date.UTC(2026, 9, 31, 12, 0, 0);
    const after = "2026-11-02T12:00:00.000Z";
    const expectedMs = Date.parse(after) - before;

    for (const tz of ["UTC", "America/New_York", "America/Los_Angeles", "Asia/Kuala_Lumpur"]) {
      const r = withTZ(tz, () => computeCountdown(after, before));
      expect(r.msLeft).toBe(expectedMs);
    }
  });
});

describe("computeCountdown — manual time edits", () => {
  // Simulates what happens when the user (or the page) advances `now` manually,
  // e.g. by clicking "Refresh countdowns". The countdown must reflect the new
  // value immediately and consistently flip into expired at the right moment.
  const expiresAt = "2026-06-01T12:00:00.000Z";

  it("decreases monotonically as `now` advances", () => {
    const t0 = Date.UTC(2026, 4, 30, 12, 0, 0);
    const a = computeCountdown(expiresAt, t0);
    const b = computeCountdown(expiresAt, t0 + HOUR);
    const c = computeCountdown(expiresAt, t0 + 5 * HOUR);
    expect(a.msLeft).toBeGreaterThan(b.msLeft);
    expect(b.msLeft).toBeGreaterThan(c.msLeft);
    expect(b.msLeft - c.msLeft).toBe(4 * HOUR);
  });

  it("flips to expired exactly at the expiry instant", () => {
    const exp = Date.parse(expiresAt);
    expect(computeCountdown(expiresAt, exp - 1).expired).toBe(false);
    expect(computeCountdown(expiresAt, exp).expired).toBe(true);
    expect(computeCountdown(expiresAt, exp + 1).expired).toBe(true);
  });

  it("expiringSoon becomes true within SOON_MS and not before", () => {
    const exp = Date.parse(expiresAt);
    expect(computeCountdown(expiresAt, exp - SOON_MS - 1).expiringSoon).toBe(false);
    expect(computeCountdown(expiresAt, exp - SOON_MS + 1).expiringSoon).toBe(true);
    expect(computeCountdown(expiresAt, exp - 60_000).expiringSoon).toBe(true);
  });

  it("treats null/undefined expiry as never-expiring", () => {
    const r = computeCountdown(null, Date.now());
    expect(r.msLeft).toBe(0);
    expect(r.expired).toBe(false);
    expect(r.expiringSoon).toBe(false);
  });
});

describe("computeCountdown — fake-timer page session", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("matches a 30s tick cadence over a simulated rewards page session", () => {
    const start = Date.UTC(2026, 4, 30, 12, 0, 0);
    vi.setSystemTime(start);
    const expiresAt = new Date(start + 90 * 60_000).toISOString(); // 90 minutes out

    const observed: number[] = [];
    for (let i = 0; i < 10; i++) {
      observed.push(computeCountdown(expiresAt, Date.now()).msLeft);
      vi.advanceTimersByTime(30_000);
    }

    // Each tick should drop msLeft by exactly 30s.
    for (let i = 1; i < observed.length; i++) {
      expect(observed[i - 1] - observed[i]).toBe(30_000);
    }
  });
});
