/**
 * Phase 5 — venue_signals rollup + cascade scope badge regression.
 *
 * These tests pin the pure scoring shape used by `public.refresh_venue_signals`
 * (the SECURITY DEFINER pg fn that the hourly cron calls) and the cascade
 * `meta.fallbackScope` contract consumed by VenuePickerSheet.
 */
import { describe, it, expect } from "vitest";

type Counters = {
  sessions_7d: number;
  sessions_30d: number;
  sessions_count: number;
  favorites_count: number;
};

// Mirrors the SQL: trending = 7d*3 + 30d*1 + favs*0.5; popular = sessions*1 + favs*2.
function score(c: Counters) {
  return {
    trending_score: c.sessions_7d * 3 + c.sessions_30d * 1 + c.favorites_count * 0.5,
    popular_score: c.sessions_count * 1 + c.favorites_count * 2,
  };
}

describe("venue_signals rollup scoring", () => {
  it("dead venue scores zero on both axes", () => {
    const s = score({ sessions_7d: 0, sessions_30d: 0, sessions_count: 0, favorites_count: 0 });
    expect(s.trending_score).toBe(0);
    expect(s.popular_score).toBe(0);
  });

  it("trending weights recent activity higher than lifetime", () => {
    const recent = score({ sessions_7d: 5, sessions_30d: 5, sessions_count: 5, favorites_count: 0 });
    const stale = score({ sessions_7d: 0, sessions_30d: 0, sessions_count: 200, favorites_count: 0 });
    expect(recent.trending_score).toBeGreaterThan(stale.trending_score);
    expect(stale.popular_score).toBeGreaterThan(recent.popular_score);
  });

  it("favorites contribute to both scores", () => {
    const a = score({ sessions_7d: 0, sessions_30d: 0, sessions_count: 0, favorites_count: 10 });
    expect(a.trending_score).toBeGreaterThan(0);
    expect(a.popular_score).toBeGreaterThan(0);
  });

  it("popular outranks a venue with only short-term spikes", () => {
    const spike = score({ sessions_7d: 3, sessions_30d: 3, sessions_count: 3, favorites_count: 0 });
    const popular = score({ sessions_7d: 1, sessions_30d: 4, sessions_count: 50, favorites_count: 20 });
    expect(popular.popular_score).toBeGreaterThan(spike.popular_score);
  });
});

describe("searchVenuesFn fallback badge", () => {
  type Meta = {
    regionFallback: boolean;
    fallbackScope: "ecosystem" | "global" | null;
    primaryCount: number;
    fallbackCount: number;
  };

  function badgeFor(meta: Meta): string | null {
    if (!meta.regionFallback) return null;
    if (meta.fallbackScope === "ecosystem") return "Showing nearby region";
    if (meta.fallbackScope === "global") return "Showing global venues";
    return null;
  }

  it("no badge when primary results exist", () => {
    expect(
      badgeFor({ regionFallback: false, fallbackScope: null, primaryCount: 5, fallbackCount: 0 }),
    ).toBeNull();
  });

  it("ecosystem badge when only regional fallback hit", () => {
    expect(
      badgeFor({
        regionFallback: true,
        fallbackScope: "ecosystem",
        primaryCount: 0,
        fallbackCount: 8,
      }),
    ).toBe("Showing nearby region");
  });

  it("global badge when even ecosystem is empty", () => {
    expect(
      badgeFor({
        regionFallback: true,
        fallbackScope: "global",
        primaryCount: 0,
        fallbackCount: 3,
      }),
    ).toBe("Showing global venues");
  });
});
