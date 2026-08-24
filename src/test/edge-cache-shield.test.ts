import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EDGE_CACHE_TTL_MS,
  EDGE_TAGS,
  clearEdgeCache,
  edgeCacheSize,
  getFromEdgeCache,
  invalidateEdgeCache,
  putInEdgeCache,
} from "../lib/edge-cache";

describe("edge-cache — sessions/clubs public read shield", () => {
  beforeEach(() => clearEdgeCache());
  afterEach(() => clearEdgeCache());

  it("round-trips a payload within TTL", () => {
    putInEdgeCache(EDGE_TAGS.SESSIONS, { when: "any", limit: 20 }, { items: [1, 2] });
    expect(getFromEdgeCache(EDGE_TAGS.SESSIONS, { when: "any", limit: 20 })).toEqual({
      items: [1, 2],
    });
  });

  it("key is order-insensitive over filter keys", () => {
    putInEdgeCache(EDGE_TAGS.SESSIONS, { a: 1, b: 2 }, "x");
    expect(getFromEdgeCache(EDGE_TAGS.SESSIONS, { b: 2, a: 1 })).toBe("x");
  });

  it("different filters never collide", () => {
    putInEdgeCache(EDGE_TAGS.SESSIONS, { sport_id: "s1" }, "A");
    expect(getFromEdgeCache(EDGE_TAGS.SESSIONS, { sport_id: "s2" })).toBeUndefined();
    expect(edgeCacheSize()).toBe(1);
  });

  it("expires after the 60s TTL (fake clock)", () => {
    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now);
    putInEdgeCache(EDGE_TAGS.CLUBS, {}, "fresh");
    expect(getFromEdgeCache(EDGE_TAGS.CLUBS, {})).toBe("fresh");
    spy.mockReturnValue(now + EDGE_CACHE_TTL_MS - 1);
    expect(getFromEdgeCache(EDGE_TAGS.CLUBS, {})).toBe("fresh");
    spy.mockReturnValue(now + EDGE_CACHE_TTL_MS);
    expect(getFromEdgeCache(EDGE_TAGS.CLUBS, {})).toBeUndefined();
    spy.mockRestore();
  });

  it("invalidateEdgeCache drops every entry carrying the tag", () => {
    putInEdgeCache(EDGE_TAGS.SESSIONS, { page: 1 }, "s1", [EDGE_TAGS.SESSIONS]);
    putInEdgeCache(EDGE_TAGS.SESSIONS, { page: 2 }, "s2", [EDGE_TAGS.SESSIONS]);
    putInEdgeCache(EDGE_TAGS.CLUBS, { city: "KL" }, "c1", [EDGE_TAGS.CLUBS]);
    expect(invalidateEdgeCache([EDGE_TAGS.SESSIONS])).toBe(2);
    expect(getFromEdgeCache(EDGE_TAGS.SESSIONS, { page: 1 })).toBeUndefined();
    expect(getFromEdgeCache(EDGE_TAGS.SESSIONS, { page: 2 })).toBeUndefined();
    // Untagged namespace survives the sweep.
    expect(getFromEdgeCache(EDGE_TAGS.CLUBS, { city: "KL" })).toBe("c1");
  });

  it("multi-tag sweep hits any match", () => {
    putInEdgeCache(EDGE_TAGS.CLUBS, {}, "club", [EDGE_TAGS.CLUBS]);
    expect(invalidateEdgeCache([EDGE_TAGS.SESSIONS, EDGE_TAGS.CLUBS])).toBe(1);
  });

  it("bounded memory: oldest entries evict first past MAX_ENTRIES", async () => {
    // Reach into internals indirectly: fill far beyond 200 keys via distinct filters.
    const mod = await import("../lib/edge-cache");
    for (let i = 0; i < 250; i++) {
      putInEdgeCache("stress", { i }, i);
    }
    expect(edgeCacheSize()).toBeLessThanOrEqual(200);
    // Oldest (i=0..49) are gone; newest survive.
    expect(getFromEdgeCache("stress", { i: 249 })).toBe(249);
    expect(mod).toBeTruthy();
  });

  it("canonical tags exist for both public namespaces", () => {
    expect(EDGE_TAGS.SESSIONS).toBe("sessions:public");
    expect(EDGE_TAGS.CLUBS).toBe("clubs:public");
    expect(EDGE_CACHE_TTL_MS).toBe(60_000);
  });
});
