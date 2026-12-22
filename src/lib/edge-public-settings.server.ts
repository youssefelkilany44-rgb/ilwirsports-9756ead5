/**
 * Edge cache in front of the two public settings reads in the root SSR loader.
 *
 * `readPublishedBranding()` and `getPublicAdProviderSettings()` are already
 * memoised inside their own modules for 60s, so the common request pays nothing.
 * The request that does pay is the first one in a fresh isolate, or the first
 * one after that 60s window expires, and it pays a database read on the critical
 * path of EVERY page: home, store, product, checkout. Measured on build 5ed7741
 * the HTML TTFB for a 21KB shell swings from 0.40s to 4.3s on the same colo, and
 * the in-isolate memo only explains the part of that tail up to the 1.5s timeout
 * these reads already carry.
 *
 * `caches.default` is shared across isolates in a colo, so a fresh isolate gets
 * a cache hit instead of a database read. The TTL matches the memo, so freshness
 * is exactly what it is today: a branding or ad-network change appears within
 * 60s, the same window the memo already imposes.
 *
 * Failure is never cached. If the read throws or times out, the caller gets the
 * same fallback it gets today, and the next request tries again.
 */

const EDGE_TTL_SECONDS = 60;

function edgeCache(): Cache | null {
  try {
    // Cloudflare Workers expose caches.default. Node and the dev server do not.
    const c = (globalThis as { caches?: { default?: Cache } }).caches;
    return c?.default ?? null;
  } catch {
    return null;
  }
}

function cacheKey(key: string): Request {
  return new Request(`https://ilwirsport-internal.invalid/edge-public-settings/${key}`, {
    method: "GET",
  });
}

export async function readEdgeCachedPublicSetting<T>(
  key: string,
  read: () => Promise<T>,
  fallback: T,
): Promise<T> {
  const cache = edgeCache();

  if (cache) {
    try {
      const hit = await cache.match(cacheKey(key));
      if (hit) {
        const parsed = (await hit.json()) as T;
        if (parsed !== null && parsed !== undefined) return parsed;
      }
    } catch {
      // A cache read must never be able to fail the page.
    }
  }

  let value: T;
  try {
    value = await read();
  } catch {
    // Same fallback the caller used before this module existed, and NOT cached:
    // a fallback served from the edge would outlive the outage that caused it.
    return fallback;
  }

  if (cache) {
    try {
      await cache.put(
        cacheKey(key),
        new Response(JSON.stringify(value), {
          headers: {
            "content-type": "application/json",
            "cache-control": `public, max-age=${EDGE_TTL_SECONDS}, s-maxage=${EDGE_TTL_SECONDS}`,
          },
        }),
      );
    } catch {
      // Writing the cache is an optimisation, never a requirement.
    }
  }

  return value;
}
