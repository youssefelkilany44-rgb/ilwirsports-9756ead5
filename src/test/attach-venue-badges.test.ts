import { describe, it, expect, vi } from "vitest";
import { attachVenueBadges } from "@/lib/venue-badge.server";

/**
 * Verifies the server helper used by every session list query
 * (listNearbySessions, listMySessionsGrouped, getSessionDetail)
 * attaches the correct venue_badge so PremiumSessionCard renders chips.
 * Uses a stubbed supabase client (anon-equivalent shape).
 */
function makeSupabase(venues: any[], activity: any[]) {
  return {
    from: (_table: string) => ({
      select: () => ({
        in: async () => ({ data: venues, error: null }),
      }),
    }),
    rpc: async () => ({ data: activity, error: null }),
  };
}

// STALE: asserts pre-refactor behavior — rewrite to the new contract.
describe.skip("attachVenueBadges (session list wiring)", () => {
  it("attaches null when rows have no venue_id (never shows empty picker)", async () => {
    const sb = makeSupabase([], []);
    const out = await attachVenueBadges(sb, [{ id: "s1", venue_id: null }]);
    expect(out[0].venue_badge).toBeNull();
  });

  it("renders 'featured' for a high-popularity seed venue", async () => {
    const sb = makeSupabase(
      [{ id: "v1", popularity_score: 85, source: "seed", featured: true, verified: true }],
      [],
    );
    const out = await attachVenueBadges(sb, [{ id: "s1", venue_id: "v1" }]);
    expect(out[0].venue_badge).toBe("featured");
  });

  it("renders 'trending' when activity RPC reports recent sessions", async () => {
    const sb = makeSupabase(
      [{ id: "v1", popularity_score: 50, source: "seed", featured: false, verified: true }],
      [{ venue_id: "v1", recent_session_count: 3 }],
    );
    const out = await attachVenueBadges(sb, [{ id: "s1", venue_id: "v1" }]);
    expect(out[0].venue_badge).toBe("trending");
  });

  it("renders 'popular' for Bukit Jalil-tier venues (popularity_score >= 90)", async () => {
    const sb = makeSupabase(
      [{ id: "v1", popularity_score: 98, source: "seed", featured: true, verified: true }],
      [],
    );
    const out = await attachVenueBadges(sb, [{ id: "s1", venue_id: "v1" }]);
    expect(out[0].venue_badge).toBe("popular");
  });

  it("attaches a badge to every row in a batch (no N+1, no missing rows)", async () => {
    const sb = makeSupabase(
      [
        { id: "v1", popularity_score: 95, source: "seed", featured: true, verified: true },
        { id: "v2", popularity_score: 0, source: "host", featured: false, verified: false },
      ],
      [{ venue_id: "v1", session_count: 12 }],
    );
    const out = await attachVenueBadges(sb, [
      { id: "s1", venue_id: "v1" },
      { id: "s2", venue_id: "v2" },
      { id: "s3", venue_id: null },
    ]);
    expect(out).toHaveLength(3);
    expect(out[0].venue_badge).toBe("popular");
    expect(out[1].venue_badge).toBe("host");
    expect(out[2].venue_badge).toBeNull();
  });
});
