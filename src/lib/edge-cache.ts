/**
 * Short-lived in-memory edge cache for hot public reads (crawler + user traffic).
 *
 * Design constraints:
 *  - Per-server-instance memory only (Cloudflare Workers / SSR pod). This is a
 *    FIRST-LINE shield against thundering herds, not a distributed cache —
 *    correctness never depends on it (TTL expiry is the only eviction needed).
 *  - Tag-based invalidation: writers call `invalidateEdgeCache(tag)` after any
 *    mutation so readers see fresh data within the same request cycle, while
 *    unrelated keys stay warm.
 *  - Never caches per-user data: only anonymous, filter-keyed public payloads
 *    are eligible (callers must guarantee this before calling `getFromEdgeCache`).
 *  - Hard cap on entries to bound memory; oldest entries drop first.
 */

const TTL_MS = 60_000;
const MAX_ENTRIES = 200;

type Entry = { at: number; payload: unknown };

const store = new Map<string, Entry>();

/** Tags currently associated with each cache key, for invalidation sweeps. */
const keyTags = new Map<string, Set<string>>();

function makeKey(namespace: string, filters: Record<string, unknown>): string {
  // Stable key: sort filter keys so {a,b} and {b,a} hit the same entry.
  const sorted = Object.keys(filters)
    .sort()
    .map((k) => `${k}=${String(filters[k] ?? "")}`)
    .join("&");
  return `${namespace}:${sorted}`;
}

/**
 * Returns the cached payload when fresh, else `undefined`.
 */
export function getFromEdgeCache<T>(namespace: string, filters: Record<string, unknown>): T | undefined {
  const key = makeKey(namespace, filters);
  const hit = store.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at >= TTL_MS) {
    store.delete(key);
    keyTags.delete(key);
    return undefined;
  }
  return hit.payload as T;
}

/**
 * Stores a payload under a namespace + filter set, tagged for invalidation.
 */
export function putInEdgeCache(
  namespace: string,
  filters: Record<string, unknown>,
  payload: unknown,
  tags: string[] = [],
): void {
  // Bound memory: drop oldest entries (Map preserves insertion order).
  while (store.size >= MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
    keyTags.delete(oldest);
  }
  const key = makeKey(namespace, filters);
  store.set(key, { at: Date.now(), payload });
  if (tags.length > 0) keyTags.set(key, new Set(tags));
}

/**
 * Invalidates every cached entry carrying ANY of the given tags.
 * Writers call this after mutations (session created / joined / cancelled,
 * club created) so public reads refresh immediately.
 */
export function invalidateEdgeCache(tags: string[]): number {
  let dropped = 0;
  for (const key of [...store.keys()]) {
    const keySet = keyTags.get(key);
    if (!keySet) continue;
    if (tags.some((t) => keySet.has(t))) {
      store.delete(key);
      keyTags.delete(key);
      dropped++;
    }
  }
  return dropped;
}

/** Test/diagnostic hook: current cache size. */
export function edgeCacheSize(): number {
  return store.size;
}

/** Test hook: clear everything. */
export function clearEdgeCache(): void {
  store.clear();
  keyTags.clear();
}

export const EDGE_CACHE_TTL_MS = TTL_MS;

/** Canonical tag names — keep in sync with writer call sites. */
export const EDGE_TAGS = {
  SESSIONS: "sessions:public",
  CLUBS: "clubs:public",
  VENUES: "venues:nearby",
} as const;
