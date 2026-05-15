import { describe, it, expect } from "vitest";
import { computeFacts, pickHeadline, pickInsight } from "@/components/LiveNearYou";
import type { DiscoverySession } from "@/lib/discovery";

// Fixed "now" so tests are deterministic.
// Friday, 2026-05-15 14:00 local time.
const NOW = new Date(2026, 4, 15, 14, 0, 0);
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

// Kuala Lumpur as the user's location.
const GEO = { lat: 3.139, lng: 101.6869 };

function mkSession(overrides: Partial<DiscoverySession> & { offsetMs: number }): DiscoverySession {
  const { offsetMs, ...rest } = overrides;
  return {
    id: rest.id ?? `s-${offsetMs}`,
    start_at: new Date(NOW.getTime() + offsetMs).toISOString(),
    capacity: 10,
    status: "open",
    lat: GEO.lat,
    lng: GEO.lng,
    sports: { name: "Football", slug: "football" },
    ...rest,
  } as DiscoverySession;
}

describe("computeFacts", () => {
  it("returns all-zero facts when sessions array is empty", () => {
    const f = computeFacts([], {}, GEO, 8, NOW);
    expect(f).toEqual({
      thisWeek: 0,
      nearby: 0,
      tonight: 0,
      almostFull: 0,
      topSport: null,
      topSportCount: 0,
      radiusKm: 8,
    });
  });

  it("ignores sessions in the past or beyond the 7-day window", () => {
    const sessions = [
      mkSession({ id: "past", offsetMs: -2 * HOUR }),
      mkSession({ id: "future", offsetMs: 10 * DAY }),
      mkSession({ id: "in-window", offsetMs: 2 * DAY }),
    ];
    const f = computeFacts(sessions, {}, GEO, 8, NOW);
    expect(f.thisWeek).toBe(1);
  });

  it("counts nearby sessions only when within radius and geo is known", () => {
    const sessions = [
      mkSession({ id: "near", offsetMs: 1 * HOUR }),
      // Move ~50km north — well outside the 8km radius.
      mkSession({ id: "far", offsetMs: 1 * HOUR, lat: GEO.lat + 0.45, lng: GEO.lng }),
    ];
    const f = computeFacts(sessions, {}, GEO, 8, NOW);
    expect(f.nearby).toBe(1);
    expect(f.thisWeek).toBe(2);

    // No geo => no nearby count, but thisWeek still works.
    const f2 = computeFacts(sessions, {}, null, 8, NOW);
    expect(f2.nearby).toBe(0);
    expect(f2.thisWeek).toBe(2);
  });

  it("flags 'tonight' only for evening (18-23) sessions occurring today", () => {
    // Evening today (18:00).
    const eveningToday = new Date(NOW);
    eveningToday.setHours(20, 0, 0, 0);
    // Morning today (09:00) — same day but not evening.
    const morningToday = new Date(NOW);
    morningToday.setHours(9, 0, 0, 0);
    // Evening tomorrow.
    const eveningTomorrow = new Date(NOW.getTime() + DAY);
    eveningTomorrow.setHours(20, 0, 0, 0);

    const sessions = [
      mkSession({ id: "evt", offsetMs: eveningToday.getTime() - NOW.getTime() }),
      mkSession({ id: "mt", offsetMs: morningToday.getTime() - NOW.getTime() }),
      mkSession({ id: "evtm", offsetMs: eveningTomorrow.getTime() - NOW.getTime() }),
    ];
    const f = computeFacts(sessions, {}, GEO, 8, NOW);
    expect(f.tonight).toBe(1);
  });

  it("counts almostFull only when joined >= 70% of capacity", () => {
    const sessions = [
      mkSession({ id: "full", offsetMs: 1 * HOUR, capacity: 10 }),     // 8/10 = 80%
      mkSession({ id: "half", offsetMs: 1 * HOUR, capacity: 10 }),     // 5/10 = 50%
      mkSession({ id: "uncapped", offsetMs: 1 * HOUR, capacity: null }), // never almostFull
    ];
    const joined = { full: 8, half: 5, uncapped: 100 };
    const f = computeFacts(sessions, joined, GEO, 8, NOW);
    expect(f.almostFull).toBe(1);
  });

  it("derives the top sport from the upcoming window only", () => {
    const sessions = [
      mkSession({ id: "f1", offsetMs: 1 * HOUR, sports: { name: "Football", slug: "f" } }),
      mkSession({ id: "f2", offsetMs: 2 * HOUR, sports: { name: "Football", slug: "f" } }),
      mkSession({ id: "p1", offsetMs: 3 * HOUR, sports: { name: "Padel", slug: "p" } }),
      // Past session shouldn't count towards top sport.
      mkSession({ id: "p2", offsetMs: -1 * HOUR, sports: { name: "Padel", slug: "p" } }),
    ];
    const f = computeFacts(sessions, {}, GEO, 8, NOW);
    expect(f.topSport).toBe("Football");
    expect(f.topSportCount).toBe(2);
  });
});

describe("pickHeadline", () => {
  it("returns 'quiet' copy when nothing is happening this week", () => {
    const f = computeFacts([], {}, GEO, 8, NOW);
    expect(pickHeadline(f, "Kuala Lumpur")).toBe("Kuala Lumpur is quiet right now");
  });

  it("uses real nearby + topSport counts, never invented numbers", () => {
    const sessions = [
      mkSession({ id: "n1", offsetMs: 1 * HOUR, sports: { name: "Football", slug: "f" } }),
      mkSession({ id: "n2", offsetMs: 2 * HOUR, sports: { name: "Football", slug: "f" } }),
    ];
    const f = computeFacts(sessions, {}, GEO, 8, NOW);
    const h = pickHeadline(f, "Kuala Lumpur");
    expect(h).toContain("2");
    expect(h).toContain("football");
    expect(h).toContain("8km");
  });

  it("falls back to 'tonight' copy when there are no nearby sessions but evening ones exist", () => {
    const evening = new Date(NOW);
    evening.setHours(20, 0, 0, 0);
    const sessions = [
      mkSession({
        id: "e1",
        offsetMs: evening.getTime() - NOW.getTime(),
        // outside radius so nearby = 0
        lat: GEO.lat + 1,
        lng: GEO.lng + 1,
      }),
    ];
    const f = computeFacts(sessions, {}, GEO, 8, NOW);
    expect(f.nearby).toBe(0);
    expect(f.tonight).toBe(1);
    expect(pickHeadline(f, "KL")).toBe("1 evening session near you tonight");
  });

  it("singularises copy correctly", () => {
    const sessions = [mkSession({ id: "n1", offsetMs: 1 * HOUR })];
    const f = computeFacts(sessions, {}, GEO, 8, NOW);
    expect(pickHeadline(f, "KL")).toMatch(/1 .*session within/);
  });
});

describe("pickInsight", () => {
  it("never hallucinates numbers when there is no data", () => {
    const f = computeFacts([], {}, GEO, 8, NOW);
    const insight = pickInsight(f, "KL");
    expect(insight).toBe("Be the first to host nearby — your community is waiting.");
    expect(insight).not.toMatch(/\d/);
  });

  it("highlights almostFull momentum when 3+ sessions are filling up", () => {
    const sessions = Array.from({ length: 4 }).map((_, i) =>
      mkSession({ id: `f${i}`, offsetMs: (i + 1) * HOUR, capacity: 10 }),
    );
    const joined = { f0: 8, f1: 9, f2: 10, f3: 7 };
    const f = computeFacts(sessions, joined, GEO, 8, NOW);
    expect(f.almostFull).toBe(4);
    expect(pickInsight(f, "KL")).toBe("4 sessions are filling up — momentum is building.");
  });

  it("uses the real top sport instead of inventing one", () => {
    const sessions = [
      mkSession({ id: "p1", offsetMs: 1 * HOUR, sports: { name: "Padel", slug: "p" } }),
      mkSession({ id: "p2", offsetMs: 2 * HOUR, sports: { name: "Padel", slug: "p" } }),
      mkSession({ id: "p3", offsetMs: 3 * HOUR, sports: { name: "Padel", slug: "p" } }),
    ];
    const f = computeFacts(sessions, {}, GEO, 8, NOW);
    const insight = pickInsight(f, "Kuala Lumpur");
    expect(insight).toContain("Padel");
    expect(insight).toContain("Kuala Lumpur");
  });

  it("recommends expanding radius when sessions exist but none are nearby", () => {
    const sessions = [
      mkSession({
        id: "far",
        offsetMs: 1 * HOUR,
        lat: GEO.lat + 1,
        lng: GEO.lng + 1,
        sports: null,
      }),
    ];
    const f = computeFacts(sessions, {}, GEO, 8, NOW);
    expect(f.nearby).toBe(0);
    expect(f.thisWeek).toBe(1);
    expect(pickInsight(f, "KL")).toBe("Expand your radius to discover more sessions nearby.");
  });
});
