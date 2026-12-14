import { describe, it, expect } from "vitest";
import { rankRecommendations, scoreCandidate, type RankCandidate } from "@/lib/recommendation-rank";

const base: RankCandidate = {
  id: "s1",
  sport: "Futsal",
  start_at: "2026-12-15T20:00:00+08:00",
  weekday: "Tuesday",
  time_band: "evening",
  distance_km: 3,
  distance_bucket: "nearby",
  spots_left: 6,
  friends_joined: 0,
  min_skill: null,
};

const c = (over: Partial<RankCandidate>): RankCandidate => ({ ...base, ...over });

describe("local recommendation ranking", () => {
  it("puts a sport the caller has joined ahead of one they have not", () => {
    const picks = rankRecommendations(
      [c({ id: "a", sport: "Badminton" }), c({ id: "b", sport: "Futsal" })],
      { joinedSports: ["Futsal"] },
    );
    expect(picks.map((p) => p.sessionId)).toEqual(["b", "a"]);
  });

  it("never recommends a full session", () => {
    const picks = rankRecommendations([c({ id: "full", spots_left: 0 }), c({ id: "open" })], {});
    expect(picks.map((p) => p.sessionId)).toEqual(["open"]);
  });

  it("prefers the nearer session inside the same bucket", () => {
    const picks = rankRecommendations(
      [c({ id: "far", distance_km: 9 }), c({ id: "near", distance_km: 2 })],
      {},
    );
    expect(picks.map((p) => p.sessionId)).toEqual(["near", "far"]);
  });

  it("prefers friends and urgency, in that order of weight", () => {
    const withFriends = scoreCandidate(c({ friends_joined: 2 }), {});
    const urgent = scoreCandidate(c({ spots_left: 2 }), {});
    expect(withFriends).toBeGreaterThan(urgent);
  });

  it("matches the preferred time band", () => {
    const picks = rankRecommendations(
      [c({ id: "morning", time_band: "morning" }), c({ id: "evening", time_band: "evening" })],
      { preferredTimeBands: ["evening"] },
    );
    expect(picks.map((p) => p.sessionId)).toEqual(["evening", "morning"]);
  });

  it("breaks ties by the sooner start, then by id", () => {
    const picks = rankRecommendations(
      [
        c({ id: "z", start_at: "2026-12-16T20:00:00+08:00" }),
        c({ id: "y", start_at: "2026-12-15T20:00:00+08:00" }),
        c({ id: "x", start_at: "2026-12-15T20:00:00+08:00" }),
      ],
      {},
    );
    expect(picks.map((p) => p.sessionId)).toEqual(["x", "y", "z"]);
  });

  it("returns at most five picks, each with a non-empty caption", () => {
    const many = Array.from({ length: 9 }, (_, i) => c({ id: `s${i}` }));
    const picks = rankRecommendations(many, {});
    expect(picks).toHaveLength(5);
    for (const p of picks) expect(p.reason.length).toBeGreaterThan(3);
  });
});
