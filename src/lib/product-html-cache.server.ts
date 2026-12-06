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

function cacheable(response: Response): boolean {
  return (
    response.status === 200 &&
    (response.headers.get("content-type") ?? "").toLowerCase().startsWith("text/html") &&
    !response.headers.has("set-cookie")
  );
}

function tag(response: Response, state: "HIT" | "STALE" | "MISS"): Response {
  const headers = new Headers(response.headers);
  headers.set("x-ilwir-html-cache", state);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function store(cache: EdgeCache, key: Request, response: Response): Promise<void> {
  if (!cacheable(response)) return;
  const headers = new Headers(response.headers);
  headers.set(CACHED_AT, String(Date.now()));
  headers.set(
    "cache-control",
    `public, max-age=0, s-maxage=${PRODUCT_HTML_FRESH_SECONDS + PRODUCT_HTML_STALE_SECONDS}`,
  );
  await cache.put(
    key,
    new Response(response.body, { status: response.status, statusText: response.statusText, headers }),
  );
}

export async function withProductHtmlCache(
  request: Request,
  ctx: WaitUntilCtx,
  produce: () => Promise<Response>,
  cacheOverride?: EdgeCache,
): Promise<Response> {
  const key = productHtmlCacheKey(request);
  const cache = cacheOverride ?? ((globalThis as { caches?: { default?: EdgeCache } }).caches?.default ?? null);
  const waitUntil = typeof ctx?.waitUntil === "function" ? ctx.waitUntil.bind(ctx) : null;
  if (!key || !cache || !waitUntil) return produce();

  try {
    const hit = await cache.match(key);
    if (hit) {
      const ageSeconds = (Date.now() - Number(hit.headers.get(CACHED_AT) ?? 0)) / 1000;
      if (ageSeconds < PRODUCT_HTML_FRESH_SECONDS) return tag(hit, "HIT");
      if (ageSeconds < PRODUCT_HTML_FRESH_SECONDS + PRODUCT_HTML_STALE_SECONDS) {
        waitUntil(
          produce()
            .then((fresh) => store(cache, key, fresh))
            .catch(() => undefined),
        );
        return tag(hit, "STALE");
      }
    }
  } catch {
    return produce();
  }

  const response = await produce();
  if (!cacheable(response)) return response;
  const forCache = response.clone();
  waitUntil(store(cache, key, forCache).catch(() => undefined));
  return tag(response, "MISS");
}
