/**
 * Prepare an anonymous, narrow-scope Arena cache. "ready" means the worker
 * acknowledged that the public HTML and the essential compiled JS/CSS are in
 * CacheStorage. Registration alone is never reported as offline-ready.
 *
 * No authenticated, session, payment, profile, or API responses are cached.
 */
export async function warmPublicArenaOffline(): Promise<"ready" | "unsupported" | "failed"> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("MessageChannel" in window)) {
    return "unsupported";
  }

  try {
    // When the network is gone, don't re-register (which would request the
    // worker script). Verify the already-controlled offline shell and cached
    // assets locally; the game remains functional regardless of this badge.
    if (navigator.onLine === false) {
      const controller = navigator.serviceWorker.controller;
      if (!controller || !controller.scriptURL.endsWith("/arena-sw.js")) return "failed";
      const cache = await caches.open("ilwir-arena-public-v2");
      const keys = (await cache.keys()).map((key) => new URL(key.url).pathname);
      return (await cache.match("/arena")) &&
        keys.some((name) => /\.js$/.test(name)) &&
        keys.some((name) => /\.css$/.test(name)) ? "ready" : "failed";
    }
    const registration = await navigator.serviceWorker.register("/arena-sw.js", { scope: "/arena" });
    if (!registration.active) await navigator.serviceWorker.ready;
    const worker = registration.active;
    if (!worker) return "failed";

    const assets = new Set<string>();
    for (const node of document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>("script[src],link[href]")) {
      const url = node instanceof HTMLScriptElement ? node.src : node.href;
      if (url) assets.add(url);
    }
    for (const item of performance.getEntriesByType("resource")) {
      if (typeof item.name === "string") assets.add(item.name);
    }

    const urls = [...assets].filter((raw) => {
      try {
        const url = new URL(raw, location.href);
        return url.origin === location.origin &&
          /\.(?:js|mjs|css|woff2?|svg|png|webp|avif)$/i.test(url.pathname) &&
          !/^\/(?:api|auth|admin|checkout|sessions|profile)(?:\/|$)/.test(url.pathname);
      } catch {
        return false;
      }
    }).sort((a, b) => {
      const important = (raw: string) => /\.(?:js|mjs|css)$/i.test(new URL(raw, location.href).pathname);
      return Number(important(b)) - Number(important(a));
    }).slice(0, 100);

    return await new Promise<"ready" | "failed">((resolve) => {
      const channel = new MessageChannel();
      let finished = false;
      const finish = (result: "ready" | "failed") => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timeout);
        channel.port1.onmessage = null;
        channel.port1.close();
        resolve(result);
      };
      // A first-time offline shell may have many code chunks to warm on
      // mobile data; the worker must acknowledge a complete cache, not a
      // premature timeout after 10 seconds.
      const timeout = window.setTimeout(() => finish("failed"), 20000);
      channel.port1.onmessage = (event: MessageEvent) =>
        finish(event.data?.type === "ARENA_WARM_RESULT" && event.data?.ready === true ? "ready" : "failed");
      try {
        worker.postMessage({ type: "ARENA_WARM_ASSETS", urls }, [channel.port2]);
      } catch {
        finish("failed");
      }
    });
  } catch {
    return "failed";
  }
}
