/**
 * Tests for withLoggedAuthFallback — structured logging around admin
 * server-fn calls. Verifies counters increment for:
 *   - auth-error (server fn throws 401)
 *   - lapsed (global auth-lapse flag already set)
 *   - empty (server fn resolves to null / [])
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  withLoggedAuthFallback,
  getAuthFallbackCounters,
  __resetAuthFallbackCountersForTests,
  logAuthFallback,
} from "@/lib/auth-fallback-log";
import {
  markAuthLapse,
  __resetAuthLapseForTests,
} from "@/lib/auth-lapse";

class HttpError extends Error {
  status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

beforeEach(() => {
  __resetAuthFallbackCountersForTests();
  __resetAuthLapseForTests();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("withLoggedAuthFallback", () => {
  it("returns fallback and increments :auth-error on 401", async () => {
    const fn = vi.fn(async () => {
      throw new HttpError(401);
    });
    const wrapped = withLoggedAuthFallback("admin-analytics", fn, null);
    const result = await wrapped();
    expect(result).toBeNull();
    expect(getAuthFallbackCounters()["admin-analytics:auth-error"]).toBe(1);
  });

  it("short-circuits with :lapsed when global lapse is set", async () => {
    markAuthLapse();
    const fn = vi.fn(async () => ({ total_users: 1 }));
    const wrapped = withLoggedAuthFallback("admin-analytics", fn, null);
    const result = await wrapped();
    expect(result).toBeNull();
    expect(fn).not.toHaveBeenCalled();
    expect(getAuthFallbackCounters()["admin-analytics:lapsed"]).toBe(1);
  });

  it("returns server value and logs :empty when array is empty", async () => {
    const fn = vi.fn(async () => [] as unknown[]);
    const wrapped = withLoggedAuthFallback("admin-activity", fn, []);
    const result = await wrapped();
    expect(result).toEqual([]);
    expect(getAuthFallbackCounters()["admin-activity:empty"]).toBe(1);
  });

  it("returns server value and logs :empty when null", async () => {
    const fn = vi.fn(async () => null);
    const wrapped = withLoggedAuthFallback("admin-analytics", fn, null);
    const result = await wrapped();
    expect(result).toBeNull();
    expect(getAuthFallbackCounters()["admin-analytics:empty"]).toBe(1);
  });

  it("does NOT log :empty on a populated response", async () => {
    const fn = vi.fn(async () => [{ id: "x" }]);
    const wrapped = withLoggedAuthFallback("admin-activity", fn, []);
    const result = await wrapped();
    expect(result).toEqual([{ id: "x" }]);
    expect(getAuthFallbackCounters()["admin-activity:empty"]).toBeUndefined();
  });

  it("re-throws non-auth errors instead of swallowing them", async () => {
    const fn = vi.fn(async () => {
      throw new Error("DB exploded");
    });
    const wrapped = withLoggedAuthFallback("admin-analytics", fn, null);
    await expect(wrapped()).rejects.toThrow("DB exploded");
  });
});

describe("logAuthFallback", () => {
  it("increments per-label/per-reason counters", () => {
    logAuthFallback("foo", "empty");
    logAuthFallback("foo", "empty");
    logAuthFallback("foo", "auth-error");
    expect(getAuthFallbackCounters()).toMatchObject({
      "foo:empty": 2,
      "foo:auth-error": 1,
    });
  });
});
