/* ILWIR Arena offline worker — dedicated narrow /arena scope.
   NEVER cache private session pages, API requests, checkouts or auth.
   The root Firebase Messaging worker continues to own other routes. */
const ARENA_CACHE = "ilwir-arena-public-v1";
const ARENA_URL = "/arena";
const permittedAsset = (url) => {
  if (url.origin !== self.location.origin) return false;
  if (/\/(api|auth|admin|checkout|sessions|profile)\//.test(url.pathname)) return false;
  return /\.(?:js|mjs|css|woff2?|svg|png|webp|avif)(?:$|\?)/i.test(url.pathname);
};
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(ARENA_CACHE);
    try {
      // Anonymous HTML only — no cookies, user state or server records cached.
      const page = await fetch(new Request(ARENA_URL, { credentials: "omit", cache: "reload" }));
      if (page.ok && page.type === "basic") await cache.put(ARENA_URL, page);
    } catch { /* offline before first warm load */ }
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith("ilwir-arena-public-") && n !== ARENA_CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "ARENA_WARM_ASSETS" || !Array.isArray(data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(ARENA_CACHE);
    const assets = [...new Set(data.urls)].slice(0, 100);
    await Promise.allSettled(assets.map(async (raw) => {
      const url = new URL(raw, self.location.origin);
      if (!permittedAsset(url)) return;
      const response = await fetch(new Request(url.href, { credentials: "omit" }));
      if (response.ok && response.type === "basic") await cache.put(url.href, response);
    }));
  })());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && (url.pathname === "/arena" || url.pathname === "/arena/")) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(ARENA_CACHE);
      return (await cache.match(ARENA_URL)) ?? Response.error();
    }));
    return;
  }
  if (!permittedAsset(url)) return;
  event.respondWith(fetch(request).then(async (response) => {
    if (response.ok && response.type === "basic") {
      const cache = await caches.open(ARENA_CACHE);
      await cache.put(url.href, response.clone());
    }
    return response;
  }).catch(async () => {
    const cache = await caches.open(ARENA_CACHE);
    return (await cache.match(url.href)) ?? Response.error();
  }));
});
