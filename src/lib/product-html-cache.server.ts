/**
 * Worker-level cache for the anonymous product page HTML.
 *
 * Why: the product page is server-rendered on every request (1-5 s time to
 * first byte). Link-preview crawlers (WhatsApp, Facebook) and first-time
 * buyers wait for that render, and a slow first byte can leave a bare preview
 * card with no title or image. The platform sends `no-cache` on HTML, so a
 * Cache-Control header alone never reaches an edge cache. This keeps a short
 * copy in the Worker's own cache (`caches.default`) instead.
 *
 * Safety rules (any one failing means "do not cache, render normally"):
 * - GET only, no Cookie / Authorization / Range header. The root document
 *   attributes are read from cookies, so only cookie-less requests share one
 *   copy. Crawlers and first visits are cookie-less.
 * - Only /product/<slug> and only tracking query params (utm_*, fbclid,
 *   gclid, igshid). The key is the bare path, so one UTM link warms them all.
 * - Only 200 text/html responses with no Set-Cookie are stored.
 * The same bytes go to every user agent. No crawler-specific content.
 *
 * Freshness: served as-is for 60 s, then served stale for up to 5 more minutes
 * while one background render refreshes it. Admin product edits show up within
 * about a minute (at most six).
 */
const PRODUCT_PATH = /^\/product\/[a-z0-9][a-z0-9-]*\/?$/i;
const TRACKING_PARAM = /^(utm_[a-z0-9_]+|fbclid|gclid|igshid)$/i;
export const PRODUCT_HTML_FRESH_SECONDS = 60;
export const PRODUCT_HTML_STALE_SECONDS = 300;
const CACHED_AT = "x-ilwir-cached-at";

type EdgeCache = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};
type WaitUntilCtx = { waitUntil?: (promise: Promise<unknown>) => void } | null | undefined;

export function productHtmlCacheKey(request: Request): Request | null {
  if (request.method !== "GET") return null;
  if (request.headers.has("cookie") || request.headers.has("authorization") || request.headers.has("range")) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }
  if (!PRODUCT_PATH.test(url.pathname)) return null;
  for (const name of url.searchParams.keys()) {
    if (!TRACKING_PARAM.test(name)) return null;
  }
  return new Request(url.origin + url.pathname.replace(/\/$/, ""), { method: "GET" });
}

/**
 * Edge keeps the copy, browsers must revalidate it.
 *
 * `s-maxage` is what makes the Worker's own cache and any shared cache hold the
 * document; `max-age=0` plus `no-cache` is what stops a returning visitor's
 * browser from reusing it. On 22 Dec 2026 a HIT left with `max-age=14400`
 * because Cloudflare's Browser Cache TTL overrides the origin max-age, which
 * means a customer could hold a four-hour-old price on the page that takes
 * money. `no-cache` survives that override. The Worker cache stores on its own
 * rules and ignores this header, so the edge copy still answers and a
 * revalidating visitor gets a cache response rather than a render.
 */
const BROWSER_REVALIDATE = `public, max-age=0, no-cache, s-maxage=${PRODUCT_HTML_FRESH_SECONDS + PRODUCT_HTML_STALE_SECONDS}`;

function cacheable(response: Response): boolean {
  return (
    response.status === 200 &&
    (response.headers.get("content-type") ?? "").toLowerCase().startsWith("text/html") &&
    !response.headers.has("set-cookie")
  );
}

function tag(
  response: Response,
  state: "HIT" | "STALE" | "MISS" | "SKIP",
  storeName?: "edge" | "local",
): Response {
  const headers = new Headers(response.headers);
  headers.set("x-ilwir-html-cache", state);
  if (storeName) headers.set("x-ilwir-html-cache-store", storeName);
  headers.set("cache-control", BROWSER_REVALIDATE);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function store(cache: EdgeCache, key: Request, response: Response): Promise<void> {
  if (!cacheable(response)) return;
  const headers = new Headers(response.headers);
  headers.set(CACHED_AT, String(Date.now()));
  headers.set("cache-control", BROWSER_REVALIDATE);
  await cache.put(
    key,
    new Response(response.body, { status: response.status, statusText: response.statusText, headers }),
  );
}

/**
 * In-process fallback store.
 *
 * The Worker's own `caches.default` is the right home for this on Cloudflare,
 * but the published site does not always run on a runtime that exposes it. The
 * previous guard (`if (!key || !cache || !waitUntil) return produce()`) then
 * handed the render straight back: no cache, no header, no log. The cache could
 * be dead in production while every unit test passed, which is exactly what the
 * live site showed on 22 Dec 2026 (five product requests, no
 * `x-ilwir-html-cache` header on any of them, 1.9-5.5 s to first byte each).
 *
 * This store keeps the same freshness rules in process memory so the cache does
 * something on any runtime, and `x-ilwir-html-cache-store` now names which store
 * answered, so a dead edge cache is visible from a single curl.
 */
export const PRODUCT_HTML_LOCAL_MAX_ENTRIES = 48;

type LocalEntry = {
  at: number;
  status: number;
  statusText: string;
  headers: Headers;
  body: ArrayBuffer;
};

const localEntries = new Map<string, LocalEntry>();

export function localProductHtmlCache(): EdgeCache {
  return {
    async match(request: Request) {
      const entry = localEntries.get(request.url);
      if (!entry) return undefined;
      const headers = new Headers(entry.headers);
      headers.set(CACHED_AT, String(entry.at));
      return new Response(entry.body.slice(0), {
        status: entry.status,
        statusText: entry.statusText,
        headers,
      });
    },
    async put(request: Request, response: Response) {
      const body = await response.arrayBuffer();
      const headers = new Headers(response.headers);
      const at = Number(headers.get(CACHED_AT) ?? 0) || Date.now();
      localEntries.delete(request.url);
      localEntries.set(request.url, {
        at,
        status: response.status,
        statusText: response.statusText,
        headers,
        body,
      });
      while (localEntries.size > PRODUCT_HTML_LOCAL_MAX_ENTRIES) {
        const oldest = localEntries.keys().next().value;
        if (oldest === undefined) break;
        localEntries.delete(oldest);
      }
    },
  };
}

export async function withProductHtmlCache(
  request: Request,
  ctx: WaitUntilCtx,
  produce: () => Promise<Response>,
  cacheOverride?: EdgeCache,
): Promise<Response> {
  const key = productHtmlCacheKey(request);
  if (!key) return produce();
  const waitUntil = typeof ctx?.waitUntil === "function" ? ctx.waitUntil.bind(ctx) : null;
  const edge = cacheOverride ?? ((globalThis as { caches?: { default?: EdgeCache } }).caches?.default ?? null);
  const storeName: "edge" | "local" = edge ? "edge" : "local";
  const cache = edge ?? localProductHtmlCache();
  // Live on 31d8984d the header appeared but every request was a MISS: the
  // runtime exposes `caches.default` yet gives the request no `ctx.waitUntil`,
  // so a fire-and-forget write is dropped when the isolate returns the
  // response. Without waitUntil the write has to finish before the response
  // leaves. A stale refresh is different: awaiting it would block on a full
  // render, so without waitUntil the stale copy is simply served and the
  // refresh waits for the next request.
  const refresh = (fresh: Promise<Response>) => {
    if (!waitUntil) return;
    waitUntil(fresh.then((r) => store(cache, key, r)).catch(() => undefined));
  };

  try {
    const hit = await cache.match(key);
    if (hit) {
      const ageSeconds = (Date.now() - Number(hit.headers.get(CACHED_AT) ?? 0)) / 1000;
      if (ageSeconds < PRODUCT_HTML_FRESH_SECONDS) return tag(hit, "HIT", storeName);
      if (ageSeconds < PRODUCT_HTML_FRESH_SECONDS + PRODUCT_HTML_STALE_SECONDS) {
        refresh(produce());
        return tag(hit, "STALE", storeName);
      }
    }
  } catch {
    return produce();
  }

  const response = await produce();
  if (!cacheable(response)) return tag(response, "SKIP", storeName);
  const forCache = response.clone();
  if (waitUntil) waitUntil(store(cache, key, forCache).catch(() => undefined));
  else await store(cache, key, forCache).catch(() => undefined);
  return tag(response, "MISS", storeName);
}
