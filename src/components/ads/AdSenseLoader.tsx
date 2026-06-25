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
 */
import { useEffect } from "react";

const SRC =
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8601180242474373";
const CONSENT_KEY = "ilwir.ads_consent";

export type AdsConsent = "granted" | "denied";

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
  } catch {
    /* storage may be blocked — ignore */
  }
}

function injectOnce() {
  if (typeof document === "undefined") return;
  if (document.querySelector('script[data-ilwir-adsense="1"]')) return;

  const s = document.createElement("script");
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = SRC;
  s.setAttribute("data-ilwir-adsense", "1");
  s.onerror = () => {
    (window as unknown as { __ilwirAdsBlocked?: boolean }).__ilwirAdsBlocked = true;
    window.dispatchEvent(new CustomEvent("ilwir:ads-failed"));
    // eslint-disable-next-line no-console
    console.warn("[adsense] failed to load (blocked / network / CSP)");
  };
  document.head.appendChild(s);
}

export function AdSenseLoader() {
  useEffect(() => {
    // Hydration-safe: only runs after mount.
    if (getAdsConsent() !== "granted") return;
    // Defer to idle so it never competes with first paint.
    const w = window as unknown as { requestIdleCallback?: (cb: () => void) => number };
    const run = () => injectOnce();
    if (typeof w.requestIdleCallback === "function") {
      w.requestIdleCallback(run);
    } else {
      window.setTimeout(run, 1200);
    }

    const onConsent = (e: Event) => {
      const next = (e as CustomEvent<AdsConsent>).detail;
      if (next === "granted") injectOnce();
    };
    window.addEventListener("ilwir:ads-consent", onConsent);
    return () => window.removeEventListener("ilwir:ads-consent", onConsent);
  }, []);

  return null;
}
