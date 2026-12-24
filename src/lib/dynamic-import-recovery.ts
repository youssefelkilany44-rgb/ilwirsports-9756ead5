type ImportLoader<T> = () => Promise<T>;

// Legacy marker key (kept only so stale entries get cleaned up).
const LEGACY_RELOAD_KEY = "ilwir:dynamic-import-reload";
// Counter (per session) of how many consecutive auto-reloads we've performed
// while still failing to load chunks. Once it exceeds MAX_RELOADS we stop
// the loop and surface a manual "Please refresh" screen instead.
const RELOAD_COUNT_KEY = "ilwir:dynamic-import-reload-count";
const MAX_RELOADS = 2;
// How long the app must stay up without a chunk failure before the counter is
// cleared, so a tab that survived an earlier deploy starts the next one fresh.
const HEALTHY_BOOT_MS = 8000;
// Query param added to the reload URL so the browser (and edge cache) fetch a
// fresh HTML shell instead of re-serving the old one that points at dead hashes.
const CACHE_BUST_PARAM = "__ilwir_v";

// Runtime-only guards. A fresh page load resets these (tests re-install too).
let recoveryScheduled = false;

// Query params that frequently carry sensitive values; always redacted before
// the URL is sent to the error reporter or analytics.
const SENSITIVE_QUERY_KEYS = [
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "code",
  "key",
  "api_key",
  "apikey",
  "secret",
  "password",
  "auth",
  "authorization",
  "session",
  "sig",
  "signature",
];

/**
 * Sanitize a URL: drop hash, redact sensitive query params, and clip length.
 * Returns null if the input cannot be parsed.
 */
export function sanitizeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(
      raw,
      typeof window !== "undefined" ? window.location.origin : "http://localhost",
    );
    u.hash = "";
    for (const key of Array.from(u.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (
        SENSITIVE_QUERY_KEYS.includes(lower) ||
        /token|secret|key|auth|password|sig/i.test(lower)
      ) {
        u.searchParams.set(key, "[redacted]");
      } else {
        // Also redact suspiciously long opaque values even on benign-looking keys.
        const v = u.searchParams.get(key) ?? "";
        if (v.length >= 32 && /^[A-Za-z0-9_\-\.]+$/.test(v)) {
          u.searchParams.set(key, "[redacted]");
        }
      }
    }
    return u.toString().slice(0, 500);
  } catch {
    return String(raw)
      .replace(/[?#].*$/, "")
      .slice(0, 500);
  }
}

function readReloadCount(): number {
  try {
    const v = Number(sessionStorage.getItem(RELOAD_COUNT_KEY) ?? "0");
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

function writeReloadCount(n: number) {
  try {
    sessionStorage.setItem(RELOAD_COUNT_KEY, String(n));
  } catch {}
}

function clearReloadState() {
  try {
    sessionStorage.removeItem(LEGACY_RELOAD_KEY);
    sessionStorage.removeItem(RELOAD_COUNT_KEY);
  } catch {}
}

/**
 * Reload with a cache-busting query param. After a deploy the old HTML shell
 * can still be served from disk/edge cache and keep pointing at chunk hashes
 * that no longer exist; a unique query forces a fresh shell + fresh manifest.
 * Falls back to a plain reload where location.replace is unavailable.
 */
function reloadWithCacheBust() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set(CACHE_BUST_PARAM, String(Date.now()));
    if (typeof window.location.replace === "function") {
      window.location.replace(url.toString());
      return;
    }
  } catch {}
  window.location.reload();
}

/** Clear the auto-reload counter once the app is confirmed healthy. */
export function markDynamicImportHealthy() {
  recoveryScheduled = false;
  clearReloadState();
}

/** Read the current reload-loop counter (for analytics dashboards / tests). */
export function getReloadLoopCount(): number {
  if (typeof sessionStorage === "undefined") return 0;
  return readReloadCount();
}

function trackChunkAnalytics(name: string, props: Record<string, unknown>) {
  void import("@/lib/analytics").then(({ track }) => track(name, props)).catch(() => {});
}

export function isDynamicImportFailure(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : String((error as { message?: unknown } | null)?.message ?? error ?? "");

  return (
    /failed to fetch dynamically imported module/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /importing a module script failed/i.test(message) ||
    /dynamically imported module/i.test(message)
  );
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function showManualRefreshScreen(opts: { offline?: boolean } = {}) {
  if (typeof document === "undefined") return;
  const existing = document.getElementById("ilwir-manual-refresh");
  if (existing) return;

  const offline = !!opts.offline;
  const title = offline ? "You appear to be offline" : "A new version is available";
  const body = offline
    ? "We couldn't reach the network to load the latest update. Please check your connection, then try again."
    : "We couldn't load the latest update automatically. Please refresh the page to continue.";

  const root = document.createElement("div");
  root.id = "ilwir-manual-refresh";
  root.setAttribute("role", "alert");
  root.setAttribute("aria-live", "assertive");
  root.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;background:#0b0b0e;color:#f6f5f1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;";
  root.innerHTML = `
    <div style="max-width:380px">
      <h1 style="font-size:22px;font-weight:700;margin:0 0 8px">${title}</h1>
      <p id="ilwir-manual-refresh-msg" style="font-size:15px;line-height:1.5;color:#bdbcb6;margin:0 0 20px">
        ${body}
      </p>
      <div style="display:flex;flex-direction:column;gap:10px;align-items:stretch">
        <button id="ilwir-manual-refresh-btn"
          aria-label="Reload the page now"
          style="min-height:44px;padding:0 20px;border-radius:9999px;border:0;background:#f6f5f1;color:#0b0b0e;font-weight:700;font-size:14px;letter-spacing:.04em;text-transform:uppercase;cursor:pointer">
          <span data-state="idle">Reload now</span>
          <span data-state="loading" style="display:none;align-items:center;justify-content:center;gap:8px">
            <span style="display:inline-block;width:14px;height:14px;border:2px solid #0b0b0e;border-top-color:transparent;border-radius:50%;animation:ilwirSpin 0.8s linear infinite"></span>
            Reloading…
          </span>
        </button>
        <a id="ilwir-manual-refresh-home" href="/"
          aria-label="Go to the homepage"
          style="min-height:44px;display:inline-flex;align-items:center;justify-content:center;padding:0 20px;border-radius:9999px;border:1px solid #2a2a2e;background:transparent;color:#f6f5f1;font-weight:600;font-size:13px;letter-spacing:.04em;text-transform:uppercase;text-decoration:none">
          Go to homepage
        </a>
      </div>
    </div>
    <style>@keyframes ilwirSpin { to { transform: rotate(360deg) } }</style>`;
  document.body.appendChild(root);

  const btn = root.querySelector<HTMLButtonElement>("#ilwir-manual-refresh-btn");
  const idle = btn?.querySelector<HTMLElement>('[data-state="idle"]');
  const loading = btn?.querySelector<HTMLElement>('[data-state="loading"]');
  btn?.addEventListener("click", () => {
    if (!btn) return;
    btn.disabled = true;
    btn.style.opacity = "0.85";
    if (idle) idle.style.display = "none";
    if (loading) loading.style.display = "inline-flex";
    trackChunkAnalytics("chunk_load.manual_refresh_clicked", {
      offline: isOffline(),
    });
    clearReloadState();
    recoveryScheduled = false;
    reloadWithCacheBust();
  });
  root.querySelector("#ilwir-manual-refresh-home")?.addEventListener("click", () => {
    trackChunkAnalytics("chunk_load.manual_home_clicked", {});
    clearReloadState();
  });

  // Live-update the message when connectivity changes so users know what to do.
  const updateForConn = () => {
    const msg = document.getElementById("ilwir-manual-refresh-msg");
    if (!msg) return;
    if (navigator.onLine === false) {
      msg.textContent = "You appear to be offline. Please check your connection, then try again.";
    }
  };
  window.addEventListener("offline", updateForConn);
  window.addEventListener("online", updateForConn);
}

function reportChunkLoadError(error: unknown, source: string, reloadCount: number) {
  const safeUrl = sanitizeUrl(typeof window !== "undefined" ? window.location.href : null);
  const route = typeof window !== "undefined" ? window.location.pathname : null;
  const offline = isOffline();

  // Mirror to analytics for per-route ChunkLoadError frequency dashboards.
  trackChunkAnalytics("chunk_load.error", {
    route,
    source,
    reloadCount,
    offline,
  });

  console.warn("[chunk-load] error", {
    route,
    source,
    reloadCount,
    offline,
    url: safeUrl,
  });

  void import("@/lib/error-reporter")
    .then(({ reportClientError }) =>
      reportClientError({
        source: "chunk-load",
        message: `ChunkLoadError on route ${route ?? "unknown"}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        stack: error instanceof Error ? (error.stack ?? null) : null,
        route,
        context: {
          recoverySource: source,
          reloadCount,
          offline,
          url: safeUrl,
        },
      }),
    )
    .catch(() => {});
}

export function recoverFromDynamicImportFailure(error: unknown, source = "unknown"): boolean {
  if (!isDynamicImportFailure(error) || typeof window === "undefined") return false;

  // 0. One recovery per page load: several listeners (asset 404, unhandled
  //    rejection, preload error) usually fire for the same stale chunk.
  if (recoveryScheduled) return true;
  recoveryScheduled = true;

  const currentCount = readReloadCount();

  // 1. Report BEFORE any reload so the server keeps a breadcrumb even if the
  //    next page load never succeeds.
  reportChunkLoadError(error, source, currentCount);

  // 2. If offline, skip the auto-reload (it will just fail again) and show
  //    the manual screen with a connectivity-focused message immediately.
  if (isOffline()) {
    trackChunkAnalytics("chunk_load.offline_blocked", {
      route: window.location.pathname,
      reloadCount: currentCount,
    });
    showManualRefreshScreen({ offline: true });
    return true;
  }

  // 3. If we've already auto-reloaded MAX_RELOADS times in a row, stop the
  //    loop and ask the user to refresh manually.
  if (currentCount >= MAX_RELOADS) {
    trackChunkAnalytics("chunk_load.loop_capped", {
      route: window.location.pathname,
      reloadCount: currentCount,
    });
    showManualRefreshScreen();
    return true;
  }

  // 4. Increment the counter so the next failure knows this is attempt N+1.
  writeReloadCount(currentCount + 1);
  trackChunkAnalytics("chunk_load.auto_reload", {
    route: window.location.pathname,
    source,
    reloadCount: currentCount + 1,
  });

  // 6. Show a brief toast 500ms before reload so the user understands the flash.
  void import("sonner")
    .then(({ toast }) =>
      toast("New version available — tap to refresh", {
        duration: 1500,
        action: {
          label: "Refresh",
          onClick: () => {
            clearReloadState();
            reloadWithCacheBust();
          },
        },
      }),
    )
    .catch(() => {});

  console.info("[dynamic-import] stale chunk detected; reloading", {
    source,
    attempt: currentCount + 1,
  });
  window.setTimeout(() => {
    // Last-chance offline check before the actual reload — if the user
    // dropped offline during the 500ms toast window, bail to manual screen.
    if (isOffline()) {
      showManualRefreshScreen({ offline: true });
      return;
    }
    reloadWithCacheBust();
  }, 500);
  return true;
}

export async function safeClientImport<T>(
  loader: ImportLoader<T>,
  source: string,
): Promise<T | null> {
  try {
    const mod = await loader();
    // Successful import → clear the reload counter so a future stale-chunk
    // event starts fresh from attempt 1.
    if (typeof window !== "undefined") clearReloadState();
    return mod;
  } catch (error) {
    if (recoverFromDynamicImportFailure(error, source)) return null;
    throw error;
  }
}

export function installDynamicImportRecovery() {
  if (typeof window === "undefined") return () => {};

  recoveryScheduled = false;
  // A page that came up cleanly clears the counter after a short healthy
  // window, so an old reload count never caps a later deploy's recovery.
  const healthyTimer = window.setTimeout(() => {
    if (!recoveryScheduled) clearReloadState();
  }, HEALTHY_BOOT_MS);

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (recoverFromDynamicImportFailure(event.reason, "unhandled-rejection")) {
      event.preventDefault();
    }
  };
  const onError = (event: ErrorEvent) => {
    recoverFromDynamicImportFailure(event.error ?? event.message, "window-error");
  };

  // Vite fires `vite:preloadError` when a chunk preload (<link rel=modulepreload>
  // / dynamic import dependency) fails — typically a tab opened before a deploy
  // asking for an asset hash that no longer exists (e.g. /assets/hand-<old>.js).
  // Without this the failure surfaces as an unhandled rejection and the tap
  // appears to do nothing.
  const onPreloadError = (event: Event) => {
    const payload = (event as Event & { payload?: unknown }).payload;
    if (
      recoverFromDynamicImportFailure(
        payload ?? "Failed to fetch dynamically imported module",
        "vite-preload-error",
      )
    ) {
      event.preventDefault();
    }
  };

  // Resource load errors (a stale modulepreload/script 404) do not bubble, so
  // listen in the capture phase and react only to same-origin JS assets.
  const onResourceError = (event: Event) => {
    const target = event.target as (HTMLElement & { src?: string; href?: string }) | null;
    if (!target || target === (window as unknown as EventTarget)) return;
    let rawUrl = "";
    if (typeof HTMLScriptElement !== "undefined" && target instanceof HTMLScriptElement) {
      rawUrl = target.src;
    } else if (typeof HTMLLinkElement !== "undefined" && target instanceof HTMLLinkElement) {
      rawUrl = target.href;
    }
    if (!rawUrl) return;
    try {
      const url = new URL(rawUrl, window.location.origin);
      if (url.origin !== window.location.origin) return;
      if (!/\.(?:m?js)$/i.test(url.pathname)) return;
      recoverFromDynamicImportFailure(
        new Error(`Failed to fetch dynamically imported module: ${url.pathname}`),
        "asset-load-error",
      );
    } catch {
      /* ignore malformed URLs */
    }
  };

  window.addEventListener("unhandledrejection", onUnhandledRejection);
  window.addEventListener("error", onError);
  window.addEventListener("vite:preloadError", onPreloadError);
  window.addEventListener("error", onResourceError, true);
  return () => {
    window.clearTimeout(healthyTimer);
    window.removeEventListener("unhandledrejection", onUnhandledRejection);
    window.removeEventListener("error", onError);
    window.removeEventListener("vite:preloadError", onPreloadError);
    window.removeEventListener("error", onResourceError, true);
  };
}
