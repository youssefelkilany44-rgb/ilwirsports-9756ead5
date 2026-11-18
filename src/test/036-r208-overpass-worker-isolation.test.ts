/**
 * R208 — Cloudflare Workers cannot transfer unresolved I/O promises between
 * requests. The production session-detail / mosque failure explicitly named
 * "This promise was created by a request that has since ended".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  createOverpassRateLimiter, isOverpassCapacityExceeded, OVERPASS_CAPACITY_ERROR,
} from "@/lib/overpass-rate-limiter";

const source = readFileSync("src/lib/nearest-mosque.functions.ts", "utf8");

describe("Spec036 R208 Overpass Worker request isolation", () => {
  it("never leaves an unfinished Promise in a module-scoped queue or dedupe map", () => {
    // Negative control: before R208 the source had an overpassChain and two
    // pending lookup maps; that reproduces the exact Cloudflare exception class.
    expect(source).not.toContain("overpassChain");
    expect(source).not.toMatch(/(?:const|let)\s+(?:inflight|listInflight)\s*=/);
    expect(source).not.toMatch(/(?:inflight|listInflight)\.get\(/);
    expect(source).toContain("runLookup(data.lat, data.lng, radius, key, now, data.refresh === true)");
    expect(source).toContain("runList(data.lat, data.lng, radius, limit, key, now, data.refresh === true)");
    // Durable-value caching and the verified stale OSM fallback remain.
    expect(source).toContain("const cache = new Map");
    expect(source).toContain("const listCache = new Map");
    expect(source).toContain("stale_since: lastGood.fetched_at");
  });
  it("reserves a bounded 1.5-second interval across callers without sharing promises", () => {
    const limiter = createOverpassRateLimiter({ intervalMs: 1500, maxWaitMs: 3000 });
    expect(limiter.reserve(10000)).toBe(0);
    expect(limiter.reserve(10000)).toBe(1500);
    expect(limiter.reserve(10000)).toBe(3000);
    expect(limiter.reserve(10000)).toBeNull(); // fail closed, don't stack hundreds of requests
  });
  it("drops excess traffic without consuming the next slot", () => {
    const limiter = createOverpassRateLimiter({ intervalMs: 1500, maxWaitMs: 3000 });
    limiter.reserve(10000);
    limiter.reserve(10000);
    limiter.reserve(10000);
    expect(limiter.reserve(10000)).toBeNull();
    expect(limiter.reserve(15000)).toBe(0); // starts immediately after idle
    expect(limiter.reserve(15000)).toBe(1500);
  });
  it("does not let different request cohorts share promises or stateful schedules", () => {
    const a = createOverpassRateLimiter();
    const b = createOverpassRateLimiter();
    expect(a.reserve(10000)).toBe(0);
    expect(a.reserve(10000)).toBe(1500);
    expect(b.reserve(10000)).toBe(0);
    // All retained fields are numeric, never an in-flight fetch/Promise.
    expect(Object.values(a).every((v) => typeof v === "function")).toBe(true);
  });
  it("does not persist a capacity-shed miss into the negative mosque caches", () => {
    expect(isOverpassCapacityExceeded(new Error(OVERPASS_CAPACITY_ERROR))).toBe(true);
    expect(isOverpassCapacityExceeded(new Error("overpass 504"))).toBe(false);
    expect(source).toContain("if (!isOverpassCapacityExceeded(error)) {");
    expect(source).toContain("cache.set(key, { at: now, ttl: UNAVAILABLE_TTL_MS, value: miss });");
    expect(source).toContain("listCache.set(key, { at: now, ttl: UNAVAILABLE_TTL_MS, value: miss });");
  });
  it("fails closed on invalid timestamps and doesn't corrupt the reservation clock", () => {
    const limiter = createOverpassRateLimiter();
    expect(limiter.reserve(Number.NaN)).toBeNull();
    expect(limiter.reserve(Number.POSITIVE_INFINITY)).toBeNull();
    expect(limiter.reserve(20000)).toBe(0);
  });
});
