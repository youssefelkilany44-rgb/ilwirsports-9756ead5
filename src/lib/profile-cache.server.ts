/**
 * Server-side profile attachment helper with a bounded TTL + LRU in-memory cache.
 *
 * Centralises profile lookups by user id so repeated requests within the
 * same session (e.g. payments console + host dashboard navigations) don't
 * re-fetch the same `profiles` rows. Also provides a stable sort that
 * prioritises users with complete profile data (display name + avatar)
 * for a better host experience.
 *
 * Safeguards:
 *  - TTL_MS: stale entries are treated as misses and evicted on touch.
 *  - MAX_ENTRIES: hard cap; the oldest (LRU) entry is evicted on insert.
 *  - getProfileCacheStats(): lightweight counters for hits/misses/evictions
 *    so we can log/observe cache behaviour under heavy use.
 *
 * Server-only — never import from client code.
 */

type Profile = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  display_tier?: string | null;
  is_verified?: boolean | null;
};

const TTL_MS = 60_000; // 1 minute — long enough to dedupe page navigations
const MAX_ENTRIES = 5_000; // hard cap to prevent unbounded growth
// Map preserves insertion order → re-insert on access for LRU semantics.
const cache = new Map<string, { p: Profile | null; at: number }>();

const stats = {
  hits: 0,
  misses: 0,
  evictionsTtl: 0,
  evictionsLru: 0,
  invalidations: 0,
  flushes: 0,
};

function fresh(at: number) {
  return Date.now() - at < TTL_MS;
}

function touch(id: string, entry: { p: Profile | null; at: number }) {
  // Move to most-recently-used position.
  cache.delete(id);
  cache.set(id, entry);
}

function setWithCap(id: string, p: Profile | null) {
  if (cache.has(id)) cache.delete(id);
  cache.set(id, { p, at: Date.now() });
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value as string | undefined;
    if (!oldest) break;
    cache.delete(oldest);
    stats.evictionsLru++;
  }
}

function logStatsThrottled() {
  // Cheap observability hook — log at coarse intervals so heavy traffic
  // doesn't flood server logs. ~every 500 lookups.
  const total = stats.hits + stats.misses;
  if (total > 0 && total % 500 === 0) {
    // eslint-disable-next-line no-console
    console.log("[profile-cache]", { size: cache.size, ...stats });
  }
}

export async function fetchProfilesByIds(
  supabase: any,
  userIds: Array<string | null | undefined>,
): Promise<Map<string, Profile | null>> {
  const ids = Array.from(
    new Set(userIds.filter((x): x is string => typeof x === "string" && !!x)),
  );
  const out = new Map<string, Profile | null>();
  const missing: string[] = [];

  for (const id of ids) {
    const hit = cache.get(id);
    if (hit && fresh(hit.at)) {
      stats.hits++;
      touch(id, hit);
      out.set(id, hit.p);
    } else {
      if (hit) {
        cache.delete(id);
        stats.evictionsTtl++;
      }
      stats.misses++;
      missing.push(id);
    }
  }

  if (missing.length) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, display_name, username, avatar_url, display_tier, is_verified")
      .in("id", missing);
    if (error) throw error;
    const byId = new Map<string, Profile>(
      (data ?? []).map((p: Profile) => [p.id, p]),
    );
    for (const id of missing) {
      const p = byId.get(id) ?? null;
      setWithCap(id, p);
      out.set(id, p);
    }
  }

  logStatsThrottled();
  return out;
}

/** Score 2 = name + avatar, 1 = name only, 0 = empty/missing. */
export function profileCompletenessScore(p: Profile | null | undefined): number {
  if (!p) return 0;
  const hasName = !!(p.display_name && p.display_name.trim()) ||
                  !!(p.username && p.username.trim());
  const hasAvatar = !!(p.avatar_url && p.avatar_url.trim());
  return (hasName ? 1 : 0) + (hasAvatar ? 1 : 0);
}

/** Sort copy of `rows` so entries with complete profiles come first. */
export function sortByProfileCompleteness<T extends { profiles?: Profile | null }>(
  rows: T[],
): T[] {
  return [...rows].sort(
    (a, b) =>
      profileCompletenessScore(b.profiles) - profileCompletenessScore(a.profiles),
  );
}

/**
 * Drop cached profile entries for the given user ids so the next
 * `fetchProfilesByIds` call re-reads fresh rows from the database. Call this
 * whenever a user mutates their profile (display_name / avatar_url / username)
 * so payments and participant lists never show stale names or avatars.
 */
export function invalidateProfileCache(
  userIds: Array<string | null | undefined>,
): number {
  let removed = 0;
  for (const id of userIds) {
    if (typeof id === "string" && id && cache.delete(id)) removed++;
  }
  stats.invalidations += removed;
  return removed;
}

/** Flush the entire profile cache (e.g. on admin bulk profile imports). */
export function invalidateAllProfiles(): number {
  const n = cache.size;
  cache.clear();
  stats.flushes++;
  return n;
}

/** Observability: snapshot of current cache stats + size + caps. */
export function getProfileCacheStats() {
  return { size: cache.size, maxEntries: MAX_ENTRIES, ttlMs: TTL_MS, ...stats };
}

/** Test-only: reset cache + stats so tests start from a clean slate. */
export function __resetProfileCacheForTests() {
  cache.clear();
  stats.hits = 0;
  stats.misses = 0;
  stats.evictionsTtl = 0;
  stats.evictionsLru = 0;
  stats.invalidations = 0;
  stats.flushes = 0;
}
