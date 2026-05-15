import { describe, it, expect } from "vitest";
import {
  filterSessionsByPrefs,
  validateReason,
  isReasonConsistent,
  deterministicReason,
  factBadges,
  getSessionFacts,
  getTimeBand,
  type SessionFacts,
} from "@/lib/recommendation-text";
import type { DiscoverySession } from "@/lib/discovery";

const KL = { lat: 3.139, lng: 101.6869 };
const NOW = new Date("2026-05-15T19:00:00+08:00"); // Friday evening KL

const baseFacts = (over: Partial<SessionFacts> = {}): SessionFacts => ({
  weekday: "Friday",
  timeBand: "evening",
  isToday: true,
  isTomorrow: false,
  distanceKm: 3,
  distanceBucket: "close",
  spotsLeft: 4,
  sport: "Football",
  venue: "Pitch 1",
  friendsJoined: 1,
  ...over,
});

const mkSession = (over: Partial<DiscoverySession>): DiscoverySession =>
  ({
    id: over.id ?? Math.random().toString(36).slice(2),
    start_at: over.start_at ?? new Date("2026-05-15T20:00:00+08:00").toISOString(),
    capacity: over.capacity ?? 10,
    status: over.status ?? "scheduled",
    ...over,
  }) as DiscoverySession;

describe("validateReason / isReasonConsistent", () => {
  it("accepts a caption that matches every fact", () => {
    const f = baseFacts();
    expect(validateReason("Tonight evening match — 1 friend joined", f)).toEqual({ ok: true });
    expect(isReasonConsistent("Tonight evening match — 1 friend joined", f)).toBe(true);
  });

  it("rejects an empty caption", () => {
    expect(validateReason("", baseFacts())).toMatchObject({ ok: false, rule: "empty" });
  });

  it("rejects a wrong weekday", () => {
    const v = validateReason("Saturday vibes", baseFacts({ weekday: "Friday" }));
    expect(v).toMatchObject({ ok: false, rule: "weekday_mismatch" });
  });

  it("rejects a wrong time band", () => {
    const v = validateReason("Morning kickoff", baseFacts({ timeBand: "evening" }));
    expect(v).toMatchObject({ ok: false, rule: "time_band_mismatch" });
  });

  it("rejects 'tonight' when not today", () => {
    const v = validateReason("Don't miss tonight", baseFacts({ isToday: false }));
    expect(v).toMatchObject({ ok: false, rule: "tonight_not_today" });
  });

  it("rejects 'tonight' when today but not evening/late_night", () => {
    const v = validateReason("Don't miss tonight", baseFacts({ timeBand: "morning" }));
    expect(v).toMatchObject({ ok: false, rule: "tonight_not_evening" });
  });

  it("rejects 'today' / 'tomorrow' mismatches", () => {
    expect(validateReason("Play today", baseFacts({ isToday: false }))).toMatchObject({
      rule: "today_mismatch",
    });
    expect(validateReason("Play tomorrow", baseFacts({ isTomorrow: false }))).toMatchObject({
      rule: "tomorrow_mismatch",
    });
  });

  it("rejects 'nearby' when session is outside the radius", () => {
    const v = validateReason("Game nearby", baseFacts({ distanceBucket: "far" }));
    expect(v).toMatchObject({ ok: false, rule: "nearby_out_of_radius" });
  });

  it("allows 'nearby' for close/nearby buckets", () => {
    expect(validateReason("Nearby pickup", baseFacts({ distanceBucket: "close" })).ok).toBe(true);
    expect(validateReason("Nearby pickup", baseFacts({ distanceBucket: "nearby" })).ok).toBe(true);
  });

  it("rejects inflated friend counts", () => {
    const v = validateReason("3 friends joined", baseFacts({ friendsJoined: 1 }));
    expect(v).toMatchObject({ ok: false, rule: "friend_count_inflated" });
  });
});

describe("getTimeBand", () => {
  it("classifies all four bands", () => {
    expect(getTimeBand(new Date("2026-05-15T07:00:00"))).toBe("morning");
    expect(getTimeBand(new Date("2026-05-15T13:00:00"))).toBe("afternoon");
    expect(getTimeBand(new Date("2026-05-15T19:00:00"))).toBe("evening");
    expect(getTimeBand(new Date("2026-05-15T23:30:00"))).toBe("late_night");
  });
});

describe("factBadges", () => {
  it("derives day/timeBand/distance labels deterministically", () => {
    expect(factBadges(baseFacts())).toEqual({
      day: "Today",
      timeBand: "Evening",
      distance: "Close",
    });
    expect(factBadges(baseFacts({ isToday: false, isTomorrow: true }))).toMatchObject({
      day: "Tomorrow",
    });
    expect(
      factBadges(baseFacts({ isToday: false, isTomorrow: false, weekday: "Sunday" })).day,
    ).toBe("Sunday");
    expect(factBadges(baseFacts({ distanceBucket: "far" })).distance).toBe("Far");
    expect(factBadges(baseFacts({ distanceBucket: "far", distanceKm: null })).distance).toBeNull();
  });
});

describe("filterSessionsByPrefs", () => {
  const joinedCounts: Record<string, number> = {};

  it("drops sessions outside the radius", () => {
    const close = mkSession({ id: "close", lat: 3.14, lng: 101.69 });
    // ~111km away
    const far = mkSession({ id: "far", lat: 4.14, lng: 101.69 });
    const out = filterSessionsByPrefs([close, far], {
      prefs: { preferred_distance_km: 5 },
      geo: KL,
      joinedCounts,
    });
    expect(out.map((s) => s.id)).toEqual(["close"]);
  });

  it("filters by favorite sports", () => {
    const a = mkSession({ id: "a", sport_id: "foot" });
    const b = mkSession({ id: "b", sport_id: "bball" });
    const out = filterSessionsByPrefs([a, b], {
      prefs: { favorite_sport_ids: ["foot"] },
      geo: null,
      joinedCounts,
    });
    expect(out.map((s) => s.id)).toEqual(["a"]);
  });

  it("filters by time band", () => {
    const morning = mkSession({
      id: "m",
      start_at: new Date("2026-05-15T07:00:00+08:00").toISOString(),
    });
    const evening = mkSession({
      id: "e",
      start_at: new Date("2026-05-15T19:00:00+08:00").toISOString(),
    });
    const out = filterSessionsByPrefs([morning, evening], {
      prefs: { preferred_time_bands: ["evening"] },
      geo: null,
      joinedCounts,
    });
    expect(out.map((s) => s.id)).toEqual(["e"]);
  });

  it("filters by skill ceiling (advanced session blocked for beginner)", () => {
    const beg = mkSession({ id: "b", min_skill: "beginner" });
    const adv = mkSession({ id: "a", min_skill: "advanced" });
    const out = filterSessionsByPrefs([beg, adv], {
      prefs: { skill_level: "beginner" },
      geo: null,
      joinedCounts,
    });
    expect(out.map((s) => s.id)).toEqual(["b"]);
  });

  it("drops cancelled and full sessions", () => {
    const cancelled = mkSession({ id: "c", status: "cancelled" });
    const full = mkSession({ id: "f", capacity: 2 });
    const ok = mkSession({ id: "o", capacity: 5 });
    const out = filterSessionsByPrefs([cancelled, full, ok], {
      prefs: null,
      geo: null,
      joinedCounts: { f: 2, o: 1 },
    });
    expect(out.map((s) => s.id)).toEqual(["f", "o"].slice(1)); // only 'o'
  });
});

// ============================================================================
// Regression: changing prefs must immediately change the recommended set AND
// keep captions / chips in sync with the filtered dataset.
// ============================================================================
describe("recommendation pipeline regression", () => {
  const sessions: DiscoverySession[] = [
    mkSession({
      id: "near-evening",
      sport_id: "foot",
      lat: 3.14,
      lng: 101.69,
      start_at: new Date("2026-05-15T19:30:00+08:00").toISOString(),
      capacity: 10,
    }),
    mkSession({
      id: "far-evening",
      sport_id: "foot",
      lat: 4.5,
      lng: 101.69,
      start_at: new Date("2026-05-15T19:30:00+08:00").toISOString(),
      capacity: 10,
    }),
    mkSession({
      id: "near-morning",
      sport_id: "foot",
      lat: 3.14,
      lng: 101.69,
      start_at: new Date("2026-05-16T07:30:00+08:00").toISOString(),
      capacity: 10,
    }),
    mkSession({
      id: "blocked-cancelled",
      sport_id: "foot",
      lat: 3.14,
      lng: 101.69,
      start_at: new Date("2026-05-15T19:30:00+08:00").toISOString(),
      capacity: 10,
      status: "cancelled",
    }),
  ];

  // Simulated AI replies — some lie, some are accurate. Pipeline must
  // replace the lying ones with deterministic captions and never keep a
  // cancelled / out-of-radius session alive.
  const aiReplies = [
    { sessionId: "near-evening", reason: "Tonight, 5 friends joined" }, // friend lie
    { sessionId: "far-evening", reason: "Nearby Friday evening" },
    { sessionId: "near-morning", reason: "Saturday morning kickoff" },
    { sessionId: "blocked-cancelled", reason: "Tonight evening" },
  ];

  type Prefs = Parameters<typeof filterSessionsByPrefs>[1]["prefs"];
  function runPipeline(prefs: Prefs) {
    const filtered = filterSessionsByPrefs(sessions, {
      prefs,
      geo: KL,
      joinedCounts: {},
    });
    const facts = new Map(
      filtered.map((s) => [
        s.id,
        getSessionFacts(s, {
          now: NOW,
          geo: KL,
          radiusKm: prefs?.preferred_distance_km ?? 25,
          joined: 0,
          friendsJoined: 0,
        }),
      ]),
    );
    const picks = aiReplies
      .filter((r) => facts.has(r.sessionId))
      .map((r) => {
        const f = facts.get(r.sessionId)!;
        const v = validateReason(r.reason, f);
        const reason = v.ok ? r.reason : deterministicReason(f);
        return { sessionId: r.sessionId, reason, badges: factBadges(f), valid: v.ok };
      });
    return { filtered, picks };
  }

  it("respects radius — far session drops out and AI pick is removed", () => {
    const { filtered, picks } = runPipeline({ preferred_distance_km: 5 });
    expect(filtered.map((s) => s.id).sort()).toEqual(["near-evening", "near-morning"]);
    expect(picks.find((p) => p.sessionId === "far-evening")).toBeUndefined();
  });

  it("respects time-band changes and updates badges instantly", () => {
    const evening = runPipeline({
      preferred_distance_km: 5,
      preferred_time_bands: ["evening"],
    });
    expect(evening.filtered.map((s) => s.id)).toEqual(["near-evening"]);
    const pick = evening.picks.find((p) => p.sessionId === "near-evening")!;
    expect(pick.badges.timeBand).toBe("Evening");
    expect(pick.badges.day).toBe("Today");

    const morning = runPipeline({
      preferred_distance_km: 5,
      preferred_time_bands: ["morning"],
    });
    expect(morning.filtered.map((s) => s.id)).toEqual(["near-morning"]);
    const mPick = morning.picks.find((p) => p.sessionId === "near-morning")!;
    expect(mPick.badges.timeBand).toBe("Morning");
    // 2026-05-16 is Saturday and not "today" relative to NOW (Friday).
    expect(mPick.badges.day).toBe("Tomorrow");
  });

  it("never surfaces blocked/cancelled sessions even when AI suggests them", () => {
    const { filtered, picks } = runPipeline({ preferred_distance_km: 5 });
    expect(filtered.find((s) => s.id === "blocked-cancelled")).toBeUndefined();
    expect(picks.find((p) => p.sessionId === "blocked-cancelled")).toBeUndefined();
  });

  it("replaces inflated AI captions with deterministic copy", () => {
    const { picks } = runPipeline({ preferred_distance_km: 5 });
    const tonight = picks.find((p) => p.sessionId === "near-evening")!;
    expect(tonight.valid).toBe(false);
    expect(tonight.reason).not.toMatch(/5 friends/);
    // Deterministic caption derives from real facts (Today + evening).
    expect(tonight.reason.toLowerCase()).toContain("today");
    expect(tonight.reason.toLowerCase()).toContain("evening");
  });

  it("badge labels stay in lockstep with the filtered dataset", () => {
    const { picks } = runPipeline({ preferred_distance_km: 5 });
    for (const p of picks) {
      // Distance bucket badge can never claim Far for a session that
      // survived the 5km radius filter.
      expect(p.badges.distance).not.toBe("Far");
    }
  });
});
