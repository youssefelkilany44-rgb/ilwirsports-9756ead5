import { describe, it, expect } from "vitest";
import { attachVenueBadges } from "@/lib/venue-badge.server";

/**
 * Performance contract: attachVenueBadges MUST issue at most 1 table query
 * (venues) + 1 RPC call (get_venue_activity_counts) regardless of row count.
 * This guards against accidental per-row N+1 regressions on every session
 * list page (Featured/Trending/Popular/Community/Host/Nearby/Recently Used).
 */
function makeSupabase() {
  const calls = { fromVenues: 0, rpcActivity: 0, otherFrom: 0, otherRpc: 0 };
  const start = (label: keyof typeof calls) => {
    const t0 = performance.now();
    return { done: () => ({ ms: performance.now() - t0, label }) };
  };
  const supabase = {
    from(table: string) {
      if (table === "venues") calls.fromVenues++;
      else calls.otherFrom++;
      const _ = start("fromVenues");
      return {
        select() {
          return this;
        },
        in() {
          _.done();
          return Promise.resolve({ data: [], error: null });
        },
      } as any;
    },
    rpc(name: string) {
      if (name === "get_venue_activity_counts") calls.rpcActivity++;
      else calls.otherRpc++;
      const _ = start("rpcActivity");
      _.done();
      return Promise.resolve({ data: [], error: null });
    },
  };
  return { supabase, calls };
}

describe("attachVenueBadges performance contract", () => {
  it("issues at most 1 venues query + 1 activity RPC for 50 rows", async () => {
    const { supabase, calls } = makeSupabase();
    const rows = Array.from({ length: 50 }, (_, i) => ({
      venue_id: `v-${i % 10}`,
      sport_id: "futsal",
    }));
    await attachVenueBadges(supabase as any, rows);
    expect(calls.fromVenues).toBeLessThanOrEqual(1);
    expect(calls.rpcActivity).toBeLessThanOrEqual(1);
    expect(calls.otherFrom + calls.otherRpc).toBe(0);
  });

  it("scales O(1) in DB calls when row count grows 10x", async () => {
    const { supabase, calls } = makeSupabase();
    const rows = Array.from({ length: 500 }, (_, i) => ({
      venue_id: `v-${i % 50}`,
      sport_id: "futsal",
    }));
    await attachVenueBadges(supabase as any, rows);
    expect(calls.fromVenues).toBeLessThanOrEqual(1);
    expect(calls.rpcActivity).toBeLessThanOrEqual(1);
  });

  it("completes attachment for 500 rows in under 100ms wall time", async () => {
    const { supabase } = makeSupabase();
    const rows = Array.from({ length: 500 }, (_, i) => ({
      venue_id: `v-${i % 50}`,
      sport_id: "futsal",
    }));
    const t0 = performance.now();
    await attachVenueBadges(supabase as any, rows);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(100);
  });

  it("makes zero DB calls when no venue_ids are present", async () => {
    const { supabase, calls } = makeSupabase();
    const rows = Array.from({ length: 20 }, () => ({ venue_id: null, sport_id: "futsal" }));
    await attachVenueBadges(supabase as any, rows);
    expect(calls.fromVenues).toBe(0);
    expect(calls.rpcActivity).toBe(0);
  });
});
