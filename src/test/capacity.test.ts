import { describe, it, expect } from "vitest";
import { computeCapacity, nextBackoffMs, CAPACITY_RETRY_BACKOFF_MS } from "@/lib/capacity";

describe("computeCapacity", () => {
  it("handles a fresh session with 0 joined", () => {
    const c = computeCapacity({ capacity: 8, joinedCount: 0 });
    expect(c).toMatchObject({
      hasCapacity: true,
      total: 8,
      taken: 0,
      remaining: 8,
      pct: 0,
      full: false,
      almostFull: false,
      oversold: false,
      oversoldBy: 0,
    });
  });

  it("marks full when remaining hits 0 (waitlist-open case)", () => {
    const c = computeCapacity({ capacity: 8, joinedCount: 8 });
    expect(c.full).toBe(true);
    expect(c.remaining).toBe(0);
    expect(c.pct).toBe(100);
    expect(c.almostFull).toBe(false); // full takes precedence
    expect(c.oversold).toBe(false);
  });

  it("clamps display when oversold (raw > capacity) and reports oversoldBy", () => {
    const c = computeCapacity({ capacity: 8, joinedCount: 10 });
    expect(c.taken).toBe(8); // clamped
    expect(c.rawTaken).toBe(10); // raw preserved
    expect(c.remaining).toBe(0);
    expect(c.pct).toBe(100);
    expect(c.full).toBe(true);
    expect(c.oversold).toBe(true);
    expect(c.oversoldBy).toBe(2);
  });

  it("handles capacity shrinking below joined count (capacity change edge case)", () => {
    // Host edited capacity from 10 -> 6, but 8 already joined
    const c = computeCapacity({ capacity: 6, joinedCount: 8 });
    expect(c.taken).toBe(6);
    expect(c.remaining).toBe(0);
    expect(c.full).toBe(true);
    expect(c.oversold).toBe(true);
    expect(c.oversoldBy).toBe(2);
  });

  it("flags almostFull at >=70% but <100%", () => {
    expect(computeCapacity({ capacity: 10, joinedCount: 7 }).almostFull).toBe(true);
    expect(computeCapacity({ capacity: 10, joinedCount: 6 }).almostFull).toBe(false);
    expect(computeCapacity({ capacity: 10, joinedCount: 10 }).almostFull).toBe(false);
  });

  it("treats null/0/negative capacity as uncapped (open)", () => {
    for (const capacity of [null, undefined, 0, -1] as const) {
      const c = computeCapacity({ capacity, joinedCount: 5 });
      expect(c.hasCapacity).toBe(false);
      expect(c.total).toBe(0);
      expect(c.taken).toBe(5);
      expect(c.remaining).toBe(0);
      expect(c.full).toBe(false);
      expect(c.oversold).toBe(false);
    }
  });

  it("treats null/negative joined count as 0", () => {
    const c1 = computeCapacity({ capacity: 8, joinedCount: null });
    expect(c1.taken).toBe(0);
    const c2 = computeCapacity({ capacity: 8, joinedCount: -3 });
    expect(c2.taken).toBe(0);
  });

  it("ignores NaN/Infinity safely", () => {
    expect(computeCapacity({ capacity: NaN, joinedCount: 5 }).hasCapacity).toBe(false);
    expect(computeCapacity({ capacity: Infinity, joinedCount: 5 }).hasCapacity).toBe(false);
    expect(computeCapacity({ capacity: 8, joinedCount: NaN }).taken).toBe(0);
  });

  it("floors fractional inputs", () => {
    const c = computeCapacity({ capacity: 8.9, joinedCount: 3.7 });
    expect(c.total).toBe(8);
    expect(c.taken).toBe(3);
  });
});

describe("nextBackoffMs", () => {
  it("returns the schedule values for early attempts", () => {
    expect(nextBackoffMs(0)).toBe(CAPACITY_RETRY_BACKOFF_MS[0]);
    expect(nextBackoffMs(1)).toBe(CAPACITY_RETRY_BACKOFF_MS[1]);
    expect(nextBackoffMs(2)).toBe(CAPACITY_RETRY_BACKOFF_MS[2]);
  });

  it("caps at the final schedule value for large attempts", () => {
    const last = CAPACITY_RETRY_BACKOFF_MS[CAPACITY_RETRY_BACKOFF_MS.length - 1];
    expect(nextBackoffMs(99)).toBe(last);
  });

  it("clamps negatives to the first delay", () => {
    expect(nextBackoffMs(-5)).toBe(CAPACITY_RETRY_BACKOFF_MS[0]);
  });
});
