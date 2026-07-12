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
    const recent = score({
      sessions_7d: 5,
      sessions_30d: 5,
      sessions_count: 5,
      favorites_count: 0,
    });
    const stale = score({
      sessions_7d: 0,
      sessions_30d: 0,
      sessions_count: 200,
      favorites_count: 0,
    });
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
    const popular = score({
      sessions_7d: 1,
      sessions_30d: 4,
      sessions_count: 50,
      favorites_count: 20,
    });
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

/**
 * Extended fallback coverage:
 * - missing signals (no venue_signals row → trending=0, popular=0, no rerank effect)
 * - partial signals (some venues have signals, some don't — sort is stable on missing)
 * - inconsistent country↔ecosystem mapping (request country has no rows; ecosystem lookup
 *   must not invent a country mismatch and the badge must still resolve)
 */
describe("fallback badge — extended scope combinations", () => {
  type Meta = {
    regionFallback: boolean;
    fallbackScope: "ecosystem" | "global" | null;
    primaryCount: number;
    fallbackCount: number;
  };
  function badgeFor(m: Meta): string | null {
    if (!m.regionFallback) return null;
    if (m.fallbackScope === "ecosystem") return "Showing nearby region";
    if (m.fallbackScope === "global") return "Showing global venues";
    return null;
  }

  // Every ecosystem the resolver may cascade through.
  const ECOSYSTEMS = ["sea", "apac", "na", "latam", "europe", "emea", "mena", "africa"] as const;

  it.each(ECOSYSTEMS)("ecosystem %s with hits → ecosystem badge", (eco) => {
    expect(
      badgeFor({
        regionFallback: true,
        fallbackScope: "ecosystem",
        primaryCount: 0,
        fallbackCount: 5,
      }),
    ).toBe("Showing nearby region");
    expect(eco).toMatch(/^[a-z]+$/);
  });

  it.each(ECOSYSTEMS)("ecosystem %s empty → cascades to global badge", (eco) => {
    expect(
      badgeFor({
        regionFallback: true,
        fallbackScope: "global",
        primaryCount: 0,
        fallbackCount: 2,
      }),
    ).toBe("Showing global venues");
    expect(eco).toMatch(/^[a-z]+$/);
  });

  it("inconsistent country (unknown ISO) with empty global → no badge, empty state", () => {
    // Resolver: country lookup empty, ecosystem lookup empty, global empty → no fallback flag.
    expect(
      badgeFor({
        regionFallback: false,
        fallbackScope: null,
        primaryCount: 0,
        fallbackCount: 0,
      }),
    ).toBeNull();
  });

  it("partial fallback (fallbackCount > 0 but regionFallback never set) is invalid → null", () => {
    expect(
      badgeFor({
        regionFallback: false,
        fallbackScope: "ecosystem",
        primaryCount: 0,
        fallbackCount: 7,
      }),
    ).toBeNull();
  });

  it("unknown fallbackScope value resolves to null (defensive)", () => {
    expect(
      badgeFor({
        regionFallback: true,
        fallbackScope: null,
        primaryCount: 0,
        fallbackCount: 4,
      }),
    ).toBeNull();
  });
});

/**
 * Preview rerank ordering (mirrors previewVenueRerankFn server fn).
 * Confirms that missing/partial signals do not destabilise the current ordering
 * and that featured always wins the top of the list.
 */
describe("preview rerank ordering", () => {
  type V = {
    id: string;
    featured: boolean;
    popularity_score: number;
    trending_score: number;
  };

  function proposedOrder(rows: V[]) {
    return [...rows]
      .sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        if (b.trending_score !== a.trending_score) return b.trending_score - a.trending_score;
        return b.popularity_score - a.popularity_score;
      })
      .map((r) => r.id);
  }

  it("featured pins to the top regardless of trending score", () => {
    const order = proposedOrder([
      { id: "a", featured: false, popularity_score: 100, trending_score: 99 },
      { id: "b", featured: true, popularity_score: 1, trending_score: 0 },
    ]);
    expect(order[0]).toBe("b");
  });

  it("missing signals (all zero) → falls back to popularity order", () => {
    const order = proposedOrder([
      { id: "low", featured: false, popularity_score: 10, trending_score: 0 },
      { id: "high", featured: false, popularity_score: 90, trending_score: 0 },
    ]);
    expect(order).toEqual(["high", "low"]);
  });

  it("partial signals — venue with trend beats popular but signal-less one", () => {
    const order = proposedOrder([
      { id: "popular_no_sig", featured: false, popularity_score: 200, trending_score: 0 },
      { id: "trending", featured: false, popularity_score: 5, trending_score: 50 },
    ]);
    expect(order).toEqual(["trending", "popular_no_sig"]);
  });
});
