/**
 * Installed-app handoff.
 *
 * When ILWIR is opened in a mobile browser (e.g. from a WhatsApp/Telegram
 * link), detect whether the user already has the PWA installed and offer a
 * one-tap "Open in ILWIR app" handoff.
 *
 * Detection strategy (best-effort, progressively enhanced):
 *  1. `display-mode: standalone` — already running inside the PWA, no banner.
 *  2. `navigator.getInstalledRelatedApps()` — Chromium/Android exposes
 *     installed PWAs matched against the manifest's `related_applications`
 *     and `id`. Only available on Chrome ≥80 Android.
 *  3. Persisted "installed" flag — once we've ever seen this browser run in
 *     standalone mode (via `appinstalled` event or display-mode match), we
 *     remember it so subsequent browser tabs can still surface the banner.
 *
 * On supported browsers (Chromium with `url_handlers` / `handle_links`
 * registered in manifest.webmanifest), tapping the banner just re-navigates
 * to the current href — the browser intercepts and launches the PWA. On
 * platforms without link capture, we fall back to a soft instruction toast.
 */

const INSTALLED_FLAG = "ilwir.app.installed.v1";

function safeStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia?.("(display-mode: standalone)").matches) return true;
    // iOS Safari legacy:
    const navAny = window.navigator as unknown as { standalone?: boolean };
    if (navAny.standalone === true) return true;
  } catch {
    /* ignore */
  }
  return false;
}

export function markInstalled(): void {
  const s = safeStorage();
  if (!s) return;
  try {
    s.setItem(INSTALLED_FLAG, String(Date.now()));
  } catch {
    /* ignore */
  }
}

export function hasInstalledFlag(): boolean {
  const s = safeStorage();
  if (!s) return false;
  try {
    return !!s.getItem(INSTALLED_FLAG);
  } catch {
    return false;
  }
}

/**
 * Resolve whether the installed app is available for handoff.
 * Safe in SSR (returns false). Resolves quickly (< 200ms).
 */
export async function detectInstalledApp(): Promise<{
  installed: boolean;
  standalone: boolean;
  source: "standalone" | "related-apps" | "flag" | "none";
}> {
  if (typeof window === "undefined") {
    return { installed: false, standalone: false, source: "none" };
  }

  if (isRunningStandalone()) {
    markInstalled();
    return { installed: true, standalone: true, source: "standalone" };
  }

  // Chromium Android only — gracefully no-op everywhere else.
  const nav = navigator as unknown as {
    getInstalledRelatedApps?: () => Promise<Array<{ platform: string; id?: string; url?: string }>>;
  };
  if (typeof nav.getInstalledRelatedApps === "function") {
    try {
      const apps = await nav.getInstalledRelatedApps();
      if (apps?.length) {
        markInstalled();
        return { installed: true, standalone: false, source: "related-apps" };
      }
    } catch {
      /* ignore */
    }
  }

  if (hasInstalledFlag()) {
    return { installed: true, standalone: false, source: "flag" };
  }

  return { installed: false, standalone: false, source: "none" };
}

/**
 * Listen for one-time install confirmation so future browser opens can
 * surface the handoff banner. Idempotent.
 */
export function bindInstallSignals(): void {
  if (typeof window === "undefined") return;
  if (isRunningStandalone()) markInstalled();
  window.addEventListener("appinstalled", () => markInstalled(), { once: false });
  try {
    window.matchMedia?.("(display-mode: standalone)").addEventListener?.("change", (e) => {
      if (e.matches) markInstalled();
    });
  } catch {
    /* ignore */
  }
}

/**
 * Attempt the actual handoff. On Chromium with manifest `handle_links:
 * "preferred"` and the current origin in `scope`, re-navigating to the
 * same URL lets the OS capture the link into the installed PWA. We also
 * try a `target=_blank` jump as a fallback so iOS users at least get the
 * "Open in app" sheet from the OS.
 */
export function launchInstalledApp(href?: string): void {
  if (typeof window === "undefined") return;
  const url = href ?? window.location.href;
  try {
    // Same-tab navigation triggers link capture on supported Chromium.
    window.location.assign(url);
  } catch {
    try {
      window.open(url, "_blank", "noopener");
    } catch {
      /* ignore */
    }
  }
}
