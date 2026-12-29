/**
 * AdSenseLoader — client-only, consent-gated AdSense bootstrap.
 *
 * - Never runs on the server (no SSR head injection → no hydration mismatch).
 * - Waits for hydration (mount effect) before touching the DOM.
 * - Gated by `ilwir.ads_consent` in localStorage. Default = "denied" (opt-in):
 *   only an explicit "granted" value yields consent. Missing, corrupted, or
 *   unreadable storage fails closed to "denied" per GDPR / Consent Mode v2.
 *   Other surfaces can flip it with `setAdsConsent(...)`.
 * - Loads the SDK only AFTER the window `load` event so a slow ad network
 *   never delays the page's load time on a cold visit.
 * - On script load failure (network block, ad-blocker, CSP), sets a global
 *   `window.__ilwirAdsBlocked = true` and dispatches `ilwir:ads-failed` so
 *   ad slot components can render a tiny in-app fallback instead of crashing.
 * - Emits analytics + structured debug log entries for every load attempt,
 *   load success, and failure. Inspect via `getAdSenseDebug()` or the
 *   `/settings/ads-debug` panel.
 */
import { useEffect } from "react";
import { track } from "@/lib/analytics";
import { adsReviewMode, adsenseLoaderAllowed } from "@/lib/ads-config";
import type { AdProvider } from "@/lib/ad-provider";
import { isAdForbiddenRoute, isAdSenseVerificationRoute } from "@/lib/worship-privacy";
import { isPublicReviewReaderPath } from "@/lib/article-review-ads";
import { runAfterWindowLoad } from "@/lib/defer-third-party";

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

/** Explicit user choice only. Null MUST NOT be interpreted as opt-in for pixels. */
export function getStoredAdsChoice(): AdsConsent | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(CONSENT_KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}
export function getAdsConsent(): AdsConsent {
  return getStoredAdsChoice() === "granted" ? "granted" : "denied";
}

/**
 * Push a Google Consent Mode v2 update. The SSR head declares `denied`
 * defaults for EEA/UK/CH, so without this call the ad tag stays
 * non-personalised there forever — flipping the in-app switch has to reach
 * the tag, not just localStorage.
 */
function pushConsentModeUpdate(next: AdsConsent) {
  const w = window as unknown as { gtag?: (...args: unknown[]) => void };
  if (typeof w.gtag !== "function") return;
  const value = next === "granted" ? "granted" : "denied";
  w.gtag("consent", "update", {
    ad_storage: value,
    ad_user_data: value,
    ad_personalization: value,
    analytics_storage: value,
  });
}

export function setAdsConsent(next: AdsConsent) {
  try {
    window.localStorage.setItem(CONSENT_KEY, next);
    pushConsentModeUpdate(next);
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

/**
 * Remove every AdSense script tag on the page when consent is withdrawn.
 *
 * This previously matched only `[data-ilwir-adsense="1"]` — the tag this
 * module injects itself — and silently left the unconditional SSR head script
 * running, so "denied" removed nothing on a normal page load. Match by src so
 * both the SSR tag and the runtime tag are covered.
 */
export function removeAdSenseScript() {
  if (typeof document === "undefined") return;
  const els = document.querySelectorAll(
    'script[data-ilwir-adsense="1"], script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]',
  );
  if (els.length > 0) {
    els.forEach((el) => el.parentNode?.removeChild(el));
    setStatus("denied");
    pushDebug({
      ts: Date.now(),
      level: "info",
      message: "script removed (consent denied)",
      detail: { removed: els.length },
    });
    track("adsense.script_removed", { removed: els.length });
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

export function AdSenseLoader({ pathname, allowPublicReviewArticle = false, provider = "adsense" }: { pathname?: string; allowPublicReviewArticle?: boolean; provider?: AdProvider } = {}) {
  useEffect(() => {
    // R247: a site can detect Ezoic without running the AdSense loader too.
    if (provider !== "adsense") {
      // R266: the review bootstrap is independent of the owner's serving
      // stack. During the AdSense review window the verification loader
      // stays on public verification routes even while another network is
      // selected; outside review mode the provider switch still wins and a
      // client-side switch must not leave the Google SDK running.
      if (!adsReviewMode()) {
        removeAdSenseScript();
        return;
      }
    }
    // 021 FR-041 — a forbidden route (worship, private messaging, checkout,
    // orders, library, settings, admin) must never load the SDK, whatever the
    // global flag says. This runs before any injection or consent work.
    const currentPath = pathname ?? (typeof location !== "undefined" ? location.pathname : "/");
    const eligibleReviewReader = allowPublicReviewArticle && isPublicReviewReaderPath(currentPath);
    // Only the SSR-proven, substantial published article on the public review
    // reader may host an article ad. The review form and all private routes
    // stay forbidden to the default loader and root AdSlot.
    if ((isAdForbiddenRoute(currentPath) && !eligibleReviewReader) ||
        (adsReviewMode() && !isAdSenseVerificationRoute(currentPath))) {
      removeAdSenseScript();
      pushConsentModeUpdate("denied");
      setStatus("denied");
      pushDebug({ ts: Date.now(), level: "info", message: `ads forbidden on ${currentPath}` });
      return;
    }
    // Every listener below is torn down by this cleanup. Without it, each route
    // change would stack another TCF and consent listener on the same window.
    const tcfHandle: { active: boolean } = { active: true };
    // ADS_ENABLED=false (owner decision 2026-09-19): ads are off, so no script
    // is injected from here either. Consent state is still honoured internally
    // (the SSR head tag is the only other injection site and it is gated too).
    if (!adsenseLoaderAllowed()) {
      pushConsentModeUpdate("denied");
      removeAdSenseScript();
      setStatus("denied");
      pushDebug({ ts: Date.now(), level: "info", message: "AdSense code and ads disabled" });
      return;
    }
    // Verification-only review: the publisher script is present on public
    // routes so Google can check ownership, but adsAllowedOnRoute() prevents
    // EVERY actual ad unit / adsbygoogle.push() during account review.
    // Consent Mode defaults are installed before this script in RootShell.
    // The SDK is appended only after window load so it cannot delay the page's
    // load event; the metadata tag and consent defaults are already in the HTML.
    if (adsReviewMode()) {
      runAfterWindowLoad(() => {
        if (tcfHandle.active) injectOnce();
      });
      pushDebug({ ts: Date.now(), level: "info", message: "review-only AdSense bootstrap; no ad units; deferred until load" });
      return () => {
        tcfHandle.active = false;
      };
    }
    if (getAdsConsent() !== "granted") {
      // Denied is not a no-op: the SSR head tag is already on the page, so we
      // must both tell the tag (consent mode) and take the script down.
      pushConsentModeUpdate("denied");
      removeAdSenseScript();
      setStatus("denied");
      pushDebug({ ts: Date.now(), level: "info", message: "consent denied at mount" });
      return;
    }
    const w = window as unknown as { requestIdleCallback?: (cb: () => void) => number };
    const run = () => {
      if (!tcfHandle.active) return;
      injectOnce();
    };
    runAfterWindowLoad(() => {
      if (typeof w.requestIdleCallback === "function") {
        w.requestIdleCallback(run);
      } else {
        window.setTimeout(run, 1200);
      }
    });

    // IAB Europe TCF v2.2 CMP Integration (Google Certified CMP Partner)
    if (typeof window !== "undefined") {
      const w = window as any;
      if (typeof w.__tcfapi === "function") {
        try {
          w.__tcfapi("addEventListener", 2, (tcData: any, success: boolean) => {
            if (!tcfHandle.active) return;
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
      if (next === "granted") {
        runAfterWindowLoad(() => {
          if (tcfHandle.active) injectOnce();
        }, 0);
      } else {
        removeAdSenseScript();
      }
    };
    window.addEventListener("ilwir:ads-consent", onConsent);
    return () => {
      tcfHandle.active = false;
      window.removeEventListener("ilwir:ads-consent", onConsent);
    };
  }, [pathname, allowPublicReviewArticle, provider]);

  return null;
}
