import { describe, expect, it } from "vitest";
import {
  buildRails,
  classifySession,
  fillPct,
  remainingSpots,
  type RailCtx,
  type DiscoverySession,
} from "@/lib/discovery";

const ctx = (overrides: Partial<RailCtx> = {}): RailCtx => ({
  now: new Date("2026-05-14T19:00:00+08:00"), // Thursday 7pm KL
  geo: { lat: 3.139, lng: 101.6869 },
  area: "Kuala Lumpur",
  prefs: null,
  joinedCounts: new Map(),
  friendsJoined: new Map(),
  viewVelocity: new Map(),
  ...overrides,
});

const make = (over: Partial<DiscoverySession>): DiscoverySession => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  start_at: over.start_at ?? new Date("2026-05-14T20:00:00+08:00").toISOString(),
  capacity: over.capacity ?? 10,
  ...over,
});

describe("classifySession", () => {
  it("tags starting_soon when within 90 min", () => {
    const s = make({ start_at: new Date("2026-05-14T19:30:00+08:00").toISOString() });
    expect(classifySession(s, ctx()).has("starting_soon")).toBe(true);
  });

  it("tags tonight for evening sessions today", () => {
    const s = make({ start_at: new Date("2026-05-14T21:00:00+08:00").toISOString() });
    expect(classifySession(s, ctx()).has("tonight")).toBe(true);
  });

  it("tags last_spots when remaining ≤ 2", () => {
    const s = make({ id: "x", capacity: 10 });
    const c = ctx({ joinedCounts: new Map([["x", 9]]) });
    expect(classifySession(s, c).has("last_spots")).toBe(true);
  });

  it("tags almost_full at 70%+", () => {
    const s = make({ id: "y", capacity: 10 });
    const c = ctx({ joinedCounts: new Map([["y", 7]]) });
    expect(classifySession(s, c).has("almost_full")).toBe(true);
  });

  it("tags trending when view velocity ≥ 5", () => {
    const s = make({ id: "z" });
    const c = ctx({ viewVelocity: new Map([["z", 12]]) });
    expect(classifySession(s, c).has("trending")).toBe(true);
  });

  it("tags your_sport when sport_id matches favorites", () => {
    const s = make({ id: "f", sport_id: "football-uuid" });
    const c = ctx({
      prefs: {
        favorite_sport_ids: ["football-uuid"],
        skill_level: "any",
        preferred_distance_km: 10,
        preferred_time_bands: ["evening"],
        barakah_mode: false,
      },
    });
    expect(classifySession(s, c).has("your_sport")).toBe(true);
  });

  it("tags competitive for advanced min_skill", () => {
    const s = make({ min_skill: "advanced" });
    expect(classifySession(s, ctx()).has("competitive")).toBe(true);
  });
});

describe("capacity helpers", () => {
  it("computes remaining and pct", () => {
    const s = make({ capacity: 10 });
    expect(remainingSpots(s, 7)).toBe(3);
    expect(fillPct(s, 7)).toBe(70);
    expect(remainingSpots(make({ capacity: null as any }), 0)).toBeNull();
  });
});

describe("buildRails", () => {
  it("drops empty rails", () => {
    const rails = buildRails([], ctx());
    expect(rails).toEqual([]);
  });

  it("builds starting-soon, tonight and nearby rails from real data", () => {
    const sessions: DiscoverySession[] = [
      make({
        id: "a",
        start_at: new Date("2026-05-14T19:30:00+08:00").toISOString(),
        lat: 3.14,
        lng: 101.69,
      }),
      make({
        id: "b",
        start_at: new Date("2026-05-14T21:00:00+08:00").toISOString(),
        lat: 3.2,
        lng: 101.7,
      }),
      make({
        id: "c",
        start_at: new Date("2026-05-17T10:00:00+08:00").toISOString(),
        lat: 3.3,
        lng: 101.8,
      }),
    ];
    const rails = buildRails(sessions, ctx());
    const ids = rails.map((r) => r.id);
    expect(ids).toContain("starting_soon");
    expect(ids).toContain("tonight");
    expect(ids).toContain("nearby_5");
    expect(ids).toContain("weekend");
  });

  it("respects geo absence by skipping nearby rails", () => {
    const sessions = [
      make({ id: "a", start_at: new Date("2026-05-14T21:00:00+08:00").toISOString() }),
    ];
    const rails = buildRails(sessions, ctx({ geo: null }));
    expect(rails.find((r) => r.id.startsWith("nearby"))).toBeUndefined();
  });

  it("never produces a rail with zero sessions", () => {
    const sessions = [
      make({ id: "a", start_at: new Date("2026-05-14T21:00:00+08:00").toISOString() }),
    ];
    const rails = buildRails(sessions, ctx());
    for (const r of rails) expect(r.sessions.length).toBeGreaterThan(0);
  });

  it("keeps nearby_5 even when its sole session also matches starting_soon", () => {
    const sessions = [
      make({
        id: "a",
        start_at: new Date("2026-05-14T19:30:00+08:00").toISOString(),
        lat: 3.14,
        lng: 101.69,
      }),
    ];
    const rails = buildRails(sessions, ctx());
    const ids = rails.map((r) => r.id);
    expect(ids).toContain("starting_soon");
    expect(ids).toContain("nearby_5");
    expect(ids.indexOf("starting_soon")).toBeLessThan(ids.indexOf("nearby_5"));
  });

  it("keeps weekend rail even when its roster is a subset of beginner/this_week", () => {
    const sessions: DiscoverySession[] = [
      make({ id: "a", start_at: new Date("2026-05-14T19:30:00+08:00").toISOString() }),
      make({ id: "b", start_at: new Date("2026-05-14T21:00:00+08:00").toISOString() }),
      make({ id: "c", start_at: new Date("2026-05-17T10:00:00+08:00").toISOString() }),
    ];
    const rails = buildRails(sessions, ctx());
    const ids = rails.map((r) => r.id);
    // weekend roster ({c}) is a STRICT subset of beginner ({a,b,c}); subset-based
    // dedup would have dropped it — guard against the regression.
    expect(ids).toContain("weekend");
    expect(ids).toContain("beginner");
  });

  it("drops only EXACT-roster duplicates among non-exempt rails", () => {
    // Two Sunday sessions → beginner == weekend == this_week roster.
    // beginner is pushed first; weekend and this_week are exact duplicates of it.
    const sessions: DiscoverySession[] = [
      make({ id: "x", start_at: new Date("2026-05-17T18:00:00+08:00").toISOString() }),
      make({ id: "y", start_at: new Date("2026-05-17T19:00:00+08:00").toISOString() }),
    ];
    const rails = buildRails(sessions, ctx());
    const ids = rails.map((r) => r.id);
    expect(ids).toContain("beginner");
    expect(ids).not.toContain("weekend");
    expect(ids).not.toContain("this_week");
  });
});
