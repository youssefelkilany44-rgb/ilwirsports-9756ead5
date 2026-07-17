/**
 * ILWIR Arena — guarded service worker registrar.
 *
 * Registers /arena-sw.js ONLY when:
 *  - production build
 *  - not inside an iframe
 *  - not a Lovable preview / dev host
 *  - not overridden with ?sw=off
 *
 * In any refused context we UNREGISTER matching stale registrations for
 * /arena-sw.js so a stray SW from a prior visit can't strand users.
 *
 * The messaging worker (/firebase-messaging-sw.js) is a SEPARATE
 * registration with its own scope — we never touch it.
 */

const ARENA_SW_URL = "/arena-sw.js";

function refused(): boolean {
  if (typeof window === "undefined") return true;
  if (!import.meta.env.PROD) return true;
  try {
    if (window.self !== window.top) return true;
  } catch {
    return true;
  }
  const h = window.location.hostname;
  if (
    h.startsWith("id-preview--") ||
    h.startsWith("preview--") ||
    h === "lovableproject.com" ||
    h.endsWith(".lovableproject.com") ||
    h === "lovableproject-dev.com" ||
    h.endsWith(".lovableproject-dev.com") ||
    h === "beta.lovable.dev" ||
    h.endsWith(".beta.lovable.dev")
  ) {
    return true;
  }
  if (new URLSearchParams(window.location.search).get("sw") === "off") return true;
  return false;
}

async function unregisterArenaSw() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const r of regs) {
      const url = r.active?.scriptURL || r.installing?.scriptURL || r.waiting?.scriptURL || "";
      if (url.endsWith(ARENA_SW_URL)) {
        await r.unregister().catch(() => {});
      }
    }
  } catch {
    /* noop */
  }
}

let registered = false;
export async function registerArenaSw(): Promise<void> {
  // A browser permits only one service-worker registration per scope. Arena
  // and FCM previously competed for `/`, intermittently replacing the push
  // worker. Push delivery is the platform-wide contract, so clear any stale
  // Arena worker and keep FCM as the sole root-scope owner.
  if (!registered || refused()) await unregisterArenaSw();
  registered = true;
}

/** Best-effort probe: is the arena route likely cacheable/loadable offline? */
export async function probeArenaOfflineReadiness(): Promise<{
  swActive: boolean;
  precached: boolean;
  navigatorOnline: boolean;
}> {
  const navigatorOnline = typeof navigator === "undefined" ? true : navigator.onLine;
  if (
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("caches" in window)
  ) {
    return { swActive: false, precached: false, navigatorOnline };
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const swActive = !!reg?.active && (reg.active.scriptURL || "").endsWith(ARENA_SW_URL);
    // Probe the workbox precache manifest bucket names — any hit ⇒ precached.
    const keys = await caches.keys();
    const precached = keys.some((k) => /workbox-precache|arena-assets|arena-html/.test(k));
    return { swActive, precached, navigatorOnline };
  } catch {
    return { swActive: false, precached: false, navigatorOnline };
  }
}
