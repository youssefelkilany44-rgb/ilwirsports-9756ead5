/**
 * Native (Capacitor) bridge.
 *
 * Single mount point that wires Capacitor plugins to the React/TanStack
 * app **without** changing any web behaviour. Every call is gated on
 * `Capacitor.isNativePlatform()` so the same code is a no-op in the
 * browser, the Lovable preview iframe, and SSR.
 *
 * What it does on iOS / Android:
 *  - Hides the native splash screen as soon as the app is hydrated.
 *  - Syncs the status bar style with the active theme (day/night).
 *  - Uses the native Keyboard plugin to drive `--kb-inset` (more accurate
 *    than visualViewport on iOS) and adds Android `resize` behaviour.
 *  - Captures `appUrlOpen` (Universal Links / App Links / custom scheme)
 *    and routes them through the TanStack router instead of forcing a
 *    web navigation — preserves SPA state.
 *  - Handles Android hardware back button: pop router history, then exit.
 *  - On `App.resume`: refreshes the Supabase session and invalidates
 *    router queries so data is fresh after a long background.
 *  - Tracks online/offline via @capacitor/network and mirrors it on
 *    `<html data-online="...">` (matches the web `navigator.onLine` shape).
 *
 * Web safety:
 *  - All plugin imports are dynamic so the web bundle never evaluates
 *    native code paths.
 *  - Failures are swallowed: native plugins are best-effort polish, not a
 *    correctness layer. Routing/auth/realtime keep working unchanged.
 */
import type { Router } from "@tanstack/react-router";

type ThemeMode = "day" | "night" | "system";

/**
 * Single source of truth for "are we running inside the Capacitor shell?".
 * Returns false on the web, in SSR, and in the Lovable preview iframe — so
 * callers can safely branch without ever touching `window.Capacitor`
 * directly (which would throw under strict TS / SSR).
 */
export function safeIsCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return !!cap?.isNativePlatform?.();
}

function isNative(): boolean {
  return safeIsCapacitor();
}

// Session-scoped flag: report misuse (e.g. a native-only API called on web)
// exactly once per page load so we get a signal without spamming.
let reportedNativeBridgeMisuse = false;
export function __resetNativeBridgeMisuseForTests() {
  reportedNativeBridgeMisuse = false;
}
function reportNativeMisuseOnce(message: string) {
  if (reportedNativeBridgeMisuse) return;
  reportedNativeBridgeMisuse = true;
  const context = {
    url: typeof window !== "undefined" ? window.location.href : null,
  };
  const route = typeof window !== "undefined" ? window.location.pathname : null;
  const fallbackPost = () => {
    try {
      void fetch("/api/public/log-error", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: "native-bridge-misuse",
          message,
          url: typeof window !== "undefined" ? window.location.href : undefined,
          userAgent:
            typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : undefined,
          phase: "native-bridge",
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* swallow */
    }
  };
  try {
    void import("@/lib/error-reporter")
      .then(({ reportClientError }) =>
        reportClientError({ source: "native-bridge-misuse", message, route, context }),
      )
      .catch(() => fallbackPost());
  } catch {
    fallbackPost();
  }
}

/**
 * Web-safe haptic feedback. On native: uses @capacitor/haptics. On web:
 * no-op (silent) and reports the misuse once per session so we know if a
 * code path is calling a native-only API from the browser.
 */
export async function triggerHaptic(style: "light" | "medium" | "heavy" = "light"): Promise<void> {
  if (!safeIsCapacitor()) {
    reportNativeMisuseOnce(`triggerHaptic(${style}) called on web — degrading to no-op`);
    return;
  }
  try {
    const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
    const map = { light: ImpactStyle.Light, medium: ImpactStyle.Medium, heavy: ImpactStyle.Heavy };
    await Haptics.impact({ style: map[style] });
  } catch {
    /* best-effort polish — never throw */
  }
}

/**
 * Translate a deep link URL (universal link, app link, or custom scheme)
 * into an internal router path. Strips the host so /session/foo on
 * ilwirsports.app, com.ilwirsports.app://session/foo, and
 * https://ilwirsports.app/session/foo all resolve to /session/foo.
 */
function urlToInternalPath(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const path = (u.pathname || "/") + (u.search || "") + (u.hash || "");
    return path.startsWith("/") ? path : "/" + path;
  } catch {
    // Custom scheme like com.ilwirsports.app:session/foo (no //)
    const idx = rawUrl.indexOf(":");
    if (idx === -1) return null;
    const tail = rawUrl.slice(idx + 1).replace(/^\/\//, "");
    return tail.startsWith("/") ? tail : "/" + tail;
  }
}

let installed = false;

export async function installNativeBridge(router: Router<any, any>): Promise<void> {
  if (installed) return;
  if (!isNative()) return;
  installed = true;

  // Run each block independently — one missing plugin shouldn't break others.
  await Promise.allSettled([
    setupSplash(),
    setupStatusBar(),
    setupKeyboard(),
    setupApp(router),
    setupNetwork(),
  ]);
}

async function setupSplash() {
  const { SplashScreen } = await import("@capacitor/splash-screen");
  // Defer hide one frame so the first paint is already there — no flash.
  requestAnimationFrame(() => {
    SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {});
  });
}

async function setupStatusBar() {
  const { StatusBar, Style } = await import("@capacitor/status-bar");
  const apply = (mode: ThemeMode) => {
    const isLight =
      mode === "day" ||
      (mode === "system" &&
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-color-scheme: light)").matches);
    StatusBar.setStyle({ style: isLight ? Style.Light : Style.Dark }).catch(() => {});
    StatusBar.setBackgroundColor?.({ color: isLight ? "#FFFFFF" : "#0A0A0A" }).catch(() => {});
  };

  // Initial pass + subscribe to the existing theme store.
  try {
    const { useThemePrefsStore } = await import("@/lib/theme-prefs");
    apply(useThemePrefsStore.getState().mode as ThemeMode);
    useThemePrefsStore.subscribe((s) => apply(s.mode as ThemeMode));
  } catch {
    apply("night");
  }
}

async function setupKeyboard() {
  const { Keyboard } = await import("@capacitor/keyboard");
  const root = document.documentElement;
  // Native keyboard events give exact pixel height — more reliable than
  // visualViewport on iOS. We mirror the same CSS variable the web hook
  // uses (`--kb-inset`) so every screen already benefits.
  Keyboard.addListener("keyboardWillShow", (info) => {
    // Claim ownership so the web visualViewport hook stops writing/clearing the
    // same variable while native events are authoritative (029 T040).
    root.dataset.kbOwner = "native";
    root.style.setProperty("--kb-inset", `${Math.round(info.keyboardHeight)}px`);
    root.dataset.kbOpen = "true";
  }).catch(() => {});
  Keyboard.addListener("keyboardWillHide", () => {
    delete root.dataset.kbOwner;
    root.style.setProperty("--kb-inset", "0px");
    root.dataset.kbOpen = "false";
  }).catch(() => {});
  // Android default; harmless on iOS.
  Keyboard.setResizeMode?.({ mode: "native" as any }).catch(() => {});
  Keyboard.setAccessoryBarVisible?.({ isVisible: false }).catch(() => {});
}

async function setupApp(router: Router<any, any>) {
  const { App } = await import("@capacitor/app");

  // Deep links — Universal Links (iOS), App Links (Android), custom scheme.
  App.addListener("appUrlOpen", (event) => {
    const path = urlToInternalPath(event.url);
    if (!path) return;
    // Use the router so SPA state (modals, scroll, query cache) survives.
    router.navigate({ to: path as any }).catch(() => {
      // Fallback to hard navigation if the router rejects an unknown path.
      window.location.assign(path);
    });
  }).catch(() => {});

  // Android hardware back button — pop history, exit at the root.
  App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
    } else {
      App.exitApp().catch(() => {});
    }
  }).catch(() => {});

  // App resume — refresh auth + revalidate active queries so a user
  // returning after hours sees fresh data and isn't silently logged out.
  App.addListener("appStateChange", async ({ isActive }) => {
    if (!isActive) return;
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      await supabase.auth.getSession();
    } catch {}
    try {
      router.invalidate();
    } catch {}
  }).catch(() => {});
}

async function setupNetwork() {
  const { Network } = await import("@capacitor/network");
  const root = document.documentElement;
  const apply = (connected: boolean) => {
    root.dataset.online = connected ? "true" : "false";
    if (!connected) window.dispatchEvent(new Event("ilwir:offline"));
    else window.dispatchEvent(new Event("ilwir:online"));
  };
  try {
    const status = await Network.getStatus();
    apply(status.connected);
  } catch {}
  Network.addListener("networkStatusChange", (s) => apply(s.connected)).catch(() => {});
}
