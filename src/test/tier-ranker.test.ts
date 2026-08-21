/**
 * Locks the pure tier-ranker boost (specs/tier-ranker Phase 1). Guards the
 * five "get seen more" perks: gated by hasPerk, fail-closed on free/lapsed,
 * elite>pro>plus, spotlight time-boxed, and the fairness cap on boosted slots.
 */
import { describe, expect, it } from "vitest";
import { tierPriorityBoost, applyBoostedOrder, SPOTLIGHT_WINDOW_MS } from "@/lib/tier-ranker";

const NOW = Date.UTC(2026, 7, 21, 12, 0, 0);

describe("tierPriorityBoost", () => {
  it("fail-closed: a free owner never gets a boost", () => {
    for (const perk of [
      "host.featured",
      "host.topOfSessions",
      "host.topOfHome",
      "clubs.featured",
    ] as const) {
      expect(tierPriorityBoost({ perk, ownerTier: "free" })).toBe(0);
    }
  });

  it("host.featured (min plus): plus=1, pro=2, elite=3", () => {
    expect(tierPriorityBoost({ perk: "host.featured", ownerTier: "plus" })).toBe(1);
    expect(tierPriorityBoost({ perk: "host.featured", ownerTier: "pro" })).toBe(2);
    expect(tierPriorityBoost({ perk: "host.featured", ownerTier: "elite" })).toBe(3);
  });

  it("host.topOfSessions (min pro): plus is NOT eligible", () => {
    expect(tierPriorityBoost({ perk: "host.topOfSessions", ownerTier: "plus" })).toBe(0);
    expect(tierPriorityBoost({ perk: "host.topOfSessions", ownerTier: "pro" })).toBe(2);
  });

  it("host.topOfHome (min elite): only elite is eligible", () => {
    expect(tierPriorityBoost({ perk: "host.topOfHome", ownerTier: "pro" })).toBe(0);
    expect(tierPriorityBoost({ perk: "host.topOfHome", ownerTier: "elite" })).toBe(3);
  });

  describe("host.spotlight7d time-box", () => {
    const perk = "host.spotlight7d" as const;
    it("boosts within the 7-day window", () => {
      const publishedAt = NOW - SPOTLIGHT_WINDOW_MS + 1000;
      expect(tierPriorityBoost({ perk, ownerTier: "plus", publishedAt, now: NOW })).toBe(1);
    });
    it("drops to 0 after 7 days", () => {
      const publishedAt = NOW - SPOTLIGHT_WINDOW_MS - 1000;
      expect(tierPriorityBoost({ perk, ownerTier: "plus", publishedAt, now: NOW })).toBe(0);
    });
    it("0 when publishedAt missing or invalid or in the future", () => {
      expect(tierPriorityBoost({ perk, ownerTier: "plus", publishedAt: null, now: NOW })).toBe(0);
      expect(tierPriorityBoost({ perk, ownerTier: "plus", publishedAt: "nope", now: NOW })).toBe(0);
      expect(tierPriorityBoost({ perk, ownerTier: "plus", publishedAt: NOW + 5000, now: NOW })).toBe(0);
    });
  });
});

describe("applyBoostedOrder", () => {
  type Item = { id: string; boost: number; sig: number };
  const boostOf = (i: Item) => i.boost;
  // Lower sig sorts first (like ORDER BY start_at ASC).
  const tieBreak = (a: Item, b: Item) => a.sig - b.sig;

  it("preserves order when nobody is boosted (safe rollout)", () => {
    const items: Item[] = [
      { id: "a", boost: 0, sig: 3 },
      { id: "b", boost: 0, sig: 1 },
      { id: "c", boost: 0, sig: 2 },
    ];
    expect(applyBoostedOrder(items, boostOf, tieBreak).map((i) => i.id)).toEqual(["b", "c", "a"]);
  });

  it("boosted items lead, ordered by boost desc then tie-break", () => {
    const items: Item[] = [
      { id: "free1", boost: 0, sig: 1 },
      { id: "pro", boost: 2, sig: 9 },
      { id: "elite", boost: 3, sig: 9 },
      { id: "free2", boost: 0, sig: 0 },
    ];
    expect(applyBoostedOrder(items, boostOf, tieBreak).map((i) => i.id)).toEqual([
      "elite",
      "pro",
      "free2",
      "free1",
    ]);
  });

  it("cap bounds pinning — overflow boosted merge back into tie-break order (fairness)", () => {
    const items: Item[] = [
      { id: "p1", boost: 1, sig: 5 },
      { id: "p2", boost: 1, sig: 6 },
      { id: "p3", boost: 1, sig: 7 },
      { id: "free", boost: 0, sig: 1 },
    ];
    // cap=1 → only one boosted item may lead; p2/p3 fall back among the rest by sig.
    const out = applyBoostedOrder(items, boostOf, tieBreak, 1).map((i) => i.id);
    expect(out[0]).toBe("p1");
    expect(out).toEqual(["p1", "free", "p2", "p3"]);
  });
});
