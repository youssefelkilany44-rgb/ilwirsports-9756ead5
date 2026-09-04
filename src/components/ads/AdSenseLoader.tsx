/**
 * AdSenseLoader — client-only, consent-gated AdSense bootstrap.
 *
 * - Never runs on the server (no SSR head injection → no hydration mismatch).
 * - Waits for hydration (mount effect) before touching the DOM.
 * - Gated by `ilwir.ads_consent` in localStorage. Default = "granted" unless
 *   the user has explicitly set it to "denied" via Settings. Other surfaces
 *   can flip it with `setAdsConsent(...)`.
 * - On script load failure (network block, ad-blocker, CSP), sets a global
 *   `window.__ilwirAdsBlocked = true` and dispatches `ilwir:ads-failed` so
 *   ad slot components can render a tiny in-app fallback instead of crashing.
 * - Emits analytics + structured debug log entries for every load attempt,
 *   load success, and failure. Inspect via `getAdSenseDebug()` or the
 *   `/settings/ads-debug` panel.
 */
import { useEffect } from "react";
import { track } from "@/lib/analytics";

const SRC =
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8601180242474373";
const CONSENT_KEY = "ilwir.ads_consent";
const DEBUG_KEY = "ilwir.ads_debug";

export type AdsConsent = "granted" | "denied";
export type AdsStatus = "idle" | "injecting" | "loaded" | "failed" | "denied";

export type AdSenseDebugEntry = {
  ts: number;
  level: "info" | "warn" | "error";
  message: string;
  detail?: Record<string, unknown>;
};

const debugLog: AdSenseDebugEntry[] = [];
const MAX_DEBUG = 50;
let currentStatus: AdsStatus = "idle";
let lastFailure: { ts: number; reason: string; src: string } | null = null;

function pushDebug(entry: AdSenseDebugEntry) {
  debugLog.push(entry);
  if (debugLog.length > MAX_DEBUG) debugLog.shift();
  try {
    window.dispatchEvent(new CustomEvent("ilwir:ads-debug", { detail: entry }));
  } catch {
    /* noop */
  }
  if (typeof window !== "undefined") {
    try {
      const persisted = JSON.stringify(debugLog.slice(-20));
      window.sessionStorage.setItem(DEBUG_KEY, persisted);
    } catch {
      /* storage may be blocked */
    }
  }
}

function setStatus(next: AdsStatus, detail?: Record<string, unknown>) {
  currentStatus = next;
  try {
    window.dispatchEvent(
      new CustomEvent("ilwir:ads-status", { detail: { status: next, ...detail } }),
    );
  } catch {
    /* noop */
  }
}

export function getAdSenseDebug(): readonly AdSenseDebugEntry[] {
  return debugLog;
}

export function getAdSenseStatus(): AdsStatus {
  return currentStatus;
}

export function getAdSenseLastFailure() {
  return lastFailure;
}

export function getAdsConsent(): AdsConsent {
  if (typeof window === "undefined") return "denied";
  try {
    const v = window.localStorage.getItem(CONSENT_KEY);
    return v === "denied" ? "denied" : "granted";
  } catch {
    return "granted";
  }
}

export function setAdsConsent(next: AdsConsent) {
  try {
    window.localStorage.setItem(CONSENT_KEY, next);
    window.dispatchEvent(new CustomEvent("ilwir:ads-consent", { detail: next }));
    pushDebug({
      ts: Date.now(),
      level: "info",
      message: `consent set: ${next}`,
    });
    track("adsense.consent_changed", { consent: next });
  } catch {
    /* storage may be blocked — ignore */
  }
}

/** Remove the injected AdSense script tag (used when simulating "denied"). */
export function removeAdSenseScript() {
  if (typeof document === "undefined") return;
  const el = document.querySelector('script[data-ilwir-adsense="1"]');
  if (el) {
    el.parentNode?.removeChild(el);
    setStatus("denied");
    pushDebug({ ts: Date.now(), level: "info", message: "script removed (consent denied)" });
    track("adsense.script_removed", {});
  }
}

function injectOnce() {
  if (typeof document === "undefined") return;
  const existing = document.querySelector<HTMLScriptElement>(
    'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]',
  );
  if (existing) {
    setStatus("loaded", { source: "existing-head-script" });
    pushDebug({ ts: Date.now(), level: "info", message: "using existing head script" });
    return;
  }

  setStatus("injecting");
  pushDebug({ ts: Date.now(), level: "info", message: "injecting script", detail: { src: SRC } });
  track("adsense.load_attempt", { src: SRC });

  const s = document.createElement("script");
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = SRC;
  s.setAttribute("data-ilwir-adsense", "1");
  s.onload = () => {
    setStatus("loaded");
    pushDebug({ ts: Date.now(), level: "info", message: "script loaded" });
    track("adsense.load_success", { src: SRC });
  };
  s.onerror = (ev) => {
    const reason = (ev as ErrorEvent)?.message || "script load error (blocked, network, or CSP)";
    lastFailure = { ts: Date.now(), reason, src: SRC };
    (window as unknown as { __ilwirAdsBlocked?: boolean }).__ilwirAdsBlocked = true;
    setStatus("failed", { reason });
    window.dispatchEvent(new CustomEvent("ilwir:ads-failed", { detail: { reason, src: SRC } }));
    pushDebug({
      ts: Date.now(),
      level: "error",
      message: "script failed to load",
      detail: {
        src: SRC,
        reason,
        cspHint:
          "If CSP is enforced, allow script-src https://pagead2.googlesyndication.com and connect-src https://*.googlesyndication.com https://*.doubleclick.net",
      },
    });
    track("adsense.load_failed", { src: SRC, reason });

    console.warn("[adsense] failed to load:", reason);
  };
  document.head.appendChild(s);
}

export function AdSenseLoader() {
  useEffect(() => {
    if (getAdsConsent() !== "granted") {
      setStatus("denied");
      pushDebug({ ts: Date.now(), level: "info", message: "consent denied at mount" });
      return;
    }
    const w = window as unknown as { requestIdleCallback?: (cb: () => void) => number };
    const run = () => injectOnce();
    if (typeof w.requestIdleCallback === "function") {
      w.requestIdleCallback(run);
    } else {
      window.setTimeout(run, 1200);
    }

    // IAB Europe TCF v2.2 CMP Integration (Google Certified CMP Partner)
    if (typeof window !== "undefined") {
      const w = window as any;
      if (typeof w.__tcfapi === "function") {
        try {
          w.__tcfapi("addEventListener", 2, (tcData: any, success: boolean) => {
            if (
              success &&
              tcData &&
              (tcData.eventStatus === "tcloaded" || tcData.eventStatus === "useractioncomplete")
            ) {
              const allowsPersonalization = Boolean(
                tcData.purpose?.consents?.[1] &&
                tcData.purpose?.consents?.[3] &&
                tcData.purpose?.consents?.[4],
              );
              setAdsConsent(allowsPersonalization ? "granted" : "denied");
              pushDebug({
                ts: Date.now(),
                level: "info",
                message: `TCF v2.2 consent resolved: ${allowsPersonalization ? "personalized" : "non-personalized"}`,
                detail: { gdprApplies: tcData.gdprApplies, eventStatus: tcData.eventStatus },
              });
            }
          });
        } catch {
          /* ignore */
        }
      }
    }

    const onConsent = (e: Event) => {
      const next = (e as CustomEvent<AdsConsent>).detail;
      if (next === "granted") injectOnce();
      else removeAdSenseScript();
    };
    window.addEventListener("ilwir:ads-consent", onConsent);
    return () => window.removeEventListener("ilwir:ads-consent", onConsent);
  }, []);

  return null;
}
