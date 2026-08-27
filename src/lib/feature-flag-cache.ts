/**
 * Remembering what the owner last switched off.
 *
 * The flag provider resolved as `live ?? data ?? DEFAULTS`, and DEFAULTS turns
 * every feature ON except three hardcoded ones. Two consequences:
 *
 *  - Any flag disabled in the database but not in that hardcoded list read as
 *    ENABLED until the fetch resolved. `tournaments` is off in production and
 *    absent from the list, so every cold load — and the SSR HTML a crawler
 *    sees — rendered Tournaments as live before flipping to unavailable.
 *  - If the flags query failed at all, `data` stayed undefined and the app fell
 *    back to DEFAULTS. A network blip re-enabled everything the owner had
 *    deliberately turned off. A kill switch that fails OPEN is not a kill
 *    switch.
 *
 * The fix is to treat the last successful fetch as the fallback instead of an
 * optimistic constant. The owner's most recent real decision survives a failed
 * refresh, and survives the gap before the next one resolves.
 *
 * Per-browser and best-effort by design: it is a memory of a decision already
 * made, never the authority. The server remains the authority.
 */

const CACHE_KEY = "ilwir.feature-flags.v1";
/** Beyond this, a remembered map is too old to trust over a fresh default. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type CachedFlags<T> = { savedAt: number; flags: T };

/** Persist the last map the server actually returned. Never throws. */
export function writeFlagCache<T>(flags: T, now = Date.now()): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: now, flags }));
  } catch {
    /* private mode, blocked storage, quota — the app must not care */
  }
}

/** The last map the server returned, or null if there isn't a usable one. */
export function readFlagCache<T>(now = Date.now()): T | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedFlags<T>;
    if (!parsed || typeof parsed.savedAt !== "number" || !parsed.flags) return null;
    if (now - parsed.savedAt > MAX_AGE_MS) return null;
    return parsed.flags;
  } catch {
    return null;
  }
}

/**
 * Which map wins.
 *
 * Realtime beats this render's fetch, which beats what the server last told
 * this browser, which beats the optimistic defaults. The point of the third
 * step is that a failed or pending fetch can no longer switch a disabled
 * feature back on.
 */
export function resolveFlags<T>(
  live: T | null | undefined,
  fetched: T | null | undefined,
  cached: T | null | undefined,
  defaults: T,
): T {
  return live ?? fetched ?? cached ?? defaults;
}

/** Exposed for tests that need to clear state between cases. */
export const FEATURE_FLAG_CACHE_KEY = CACHE_KEY;
export const FEATURE_FLAG_CACHE_MAX_AGE_MS = MAX_AGE_MS;
