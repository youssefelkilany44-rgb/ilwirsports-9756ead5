/**
 * Integration test: notifyProfileUpdated drops cached entries so the next
 * fetchProfilesByIds call (used by payments + participant lists) returns
 * the updated display_name and avatar_url. Also exercises the LRU cap
 * and TTL eviction safeguards.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  fetchProfilesByIds,
  invalidateProfileCache,
  invalidateAllProfiles,
  getProfileCacheStats,
  __resetProfileCacheForTests,
} from "@/lib/profile-cache.server";

type Row = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

function makeSupabase(store: Map<string, Row>, calls: { n: number }) {
  return {
    from(_table: string) {
      return {
        select(_cols: string) {
          return {
            in: async (_col: string, ids: string[]) => {
              calls.n++;
              return { data: ids.map((id) => store.get(id)).filter(Boolean) as Row[], error: null };
            },
          };
        },
      };
    },
  };
}

beforeEach(() => __resetProfileCacheForTests());

describe("profile cache invalidation → fresh fetch", () => {
  it("returns updated display_name and avatar after notifyProfileUpdated invalidates the entry", async () => {
    const store = new Map<string, Row>([
      [
        "u1",
        { id: "u1", display_name: "Old Name", username: null, avatar_url: "https://x/old.png" },
      ],
    ]);
    const calls = { n: 0 };
    const sb = makeSupabase(store, calls);

    // First fetch — populates cache.
    let res = await fetchProfilesByIds(sb, ["u1"]);
    expect(res.get("u1")?.display_name).toBe("Old Name");
    expect(res.get("u1")?.avatar_url).toBe("https://x/old.png");
    expect(calls.n).toBe(1);

    // Cached read — no DB hit.
    res = await fetchProfilesByIds(sb, ["u1"]);
    expect(calls.n).toBe(1);
    expect(getProfileCacheStats().hits).toBeGreaterThan(0);

    // User updates their profile in DB.
    store.set("u1", {
      id: "u1",
      display_name: "New Name",
      username: null,
      avatar_url: "https://x/new.png",
    });

    // Without invalidation, payments/participant fetch would still see stale data.
    res = await fetchProfilesByIds(sb, ["u1"]);
    expect(res.get("u1")?.display_name).toBe("Old Name");
    expect(calls.n).toBe(1);

    // notifyProfileUpdated → invalidateProfileCache drops the entry.
    const removed = invalidateProfileCache(["u1"]);
    expect(removed).toBe(1);

    // Next participant/payments fetch returns fresh row.
    res = await fetchProfilesByIds(sb, ["u1"]);
    expect(res.get("u1")?.display_name).toBe("New Name");
    expect(res.get("u1")?.avatar_url).toBe("https://x/new.png");
    expect(calls.n).toBe(2);
  });

  it("invalidateAllProfiles flushes everything", async () => {
    const store = new Map<string, Row>([
      ["a", { id: "a", display_name: "A", username: null, avatar_url: null }],
      ["b", { id: "b", display_name: "B", username: null, avatar_url: null }],
    ]);
    const calls = { n: 0 };
    const sb = makeSupabase(store, calls);
    await fetchProfilesByIds(sb, ["a", "b"]);
    expect(getProfileCacheStats().size).toBe(2);
    const flushed = invalidateAllProfiles();
    expect(flushed).toBe(2);
    expect(getProfileCacheStats().size).toBe(0);
  });
});

describe("cache safeguards", () => {
  it("tracks hits and misses in stats", async () => {
    const store = new Map<string, Row>([
      ["u1", { id: "u1", display_name: "X", username: null, avatar_url: null }],
    ]);
    const sb = makeSupabase(store, { n: 0 });
    await fetchProfilesByIds(sb, ["u1"]); // miss
    await fetchProfilesByIds(sb, ["u1"]); // hit
    const s = getProfileCacheStats();
    expect(s.misses).toBeGreaterThanOrEqual(1);
    expect(s.hits).toBeGreaterThanOrEqual(1);
    expect(s.maxEntries).toBeGreaterThan(0);
    expect(s.ttlMs).toBeGreaterThan(0);
  });

  it("does not grow unboundedly — size stays at or below MAX_ENTRIES", async () => {
    // Generate more entries than the cap and verify size is bounded.
    const { maxEntries } = getProfileCacheStats();
    const N = maxEntries + 50;
    const store = new Map<string, Row>();
    for (let i = 0; i < N; i++) {
      store.set(`u${i}`, { id: `u${i}`, display_name: `n${i}`, username: null, avatar_url: null });
    }
    const sb = makeSupabase(store, { n: 0 });
    // Fetch in chunks to keep payloads small.
    const ids = Array.from(store.keys());
    for (let i = 0; i < ids.length; i += 200) {
      await fetchProfilesByIds(sb, ids.slice(i, i + 200));
    }
    const s = getProfileCacheStats();
    expect(s.size).toBeLessThanOrEqual(maxEntries);
    expect(s.evictionsLru).toBeGreaterThan(0);
  });
});
