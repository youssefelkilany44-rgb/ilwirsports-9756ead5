/** Warm only the public Arena's anonymous shell and static assets.
 * A separate /arena scoped worker cannot intercept authenticated sessions. */
export async function warmPublicArenaOffline(): Promise<"ready" | "unsupported" | "failed"> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return "unsupported";
  try {
    const registration = await navigator.serviceWorker.register("/arena-sw.js", { scope: "/arena" });
    const ready = registration.active || registration.waiting || registration.installing;
    if (!ready) return "failed";
    const assets = new Set<string>();
    for (const node of document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>("script[src],link[href]")) {
      const href = node instanceof HTMLScriptElement ? node.src : node.href;
      if (href) assets.add(href);
    }
    for (const item of performance.getEntriesByType("resource")) {
      if (typeof item.name === "string") assets.add(item.name);
    }
    const urls = Array.from(assets).filter((href) => {
      try {
        const u = new URL(href, location.href);
        return u.origin === location.origin && /\.(?:js|mjs|css|woff2?|svg|png|webp|avif)(?:$|\?)/i.test(u.pathname);
      } catch { return false; }
    });
    const worker = registration.active || registration.waiting || registration.installing;
    worker?.postMessage({ type: "ARENA_WARM_ASSETS", urls });
    return "ready";
  } catch { return "failed"; }
}
