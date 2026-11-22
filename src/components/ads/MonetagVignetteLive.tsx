/**
 * Spec036 R255: real Monetag Vignette zone #12322236 on the explicitly
 * enabled /play publisher surface. Vignette is an overlay, not a banner.
 * Consent is stored once; nobody must press a manual QA/test button.
 * Vendor offers no documented teardown SDK: DOM script removal is best-effort,
 * not a guarantee that previously executed third-party handlers disappear.
 */
import { useEffect } from "react";
import { getAdsConsent } from "./AdSenseLoader";

export const MONETAG_ZONE = "12322236";
export const MONETAG_VIGNETTE_SRC = "https://n6wxm.com/vignette.min.js";

type MonetagWindow = Window & { __ilwirLoadMonetagVignette?: () => boolean; __ilwirMonetagEnabled?: boolean };

function removeInjectedTag() {
  document.querySelectorAll('script[data-zone="12322236"]').forEach((tag) => tag.remove());
}
export function MonetagVignetteLive({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    (window as MonetagWindow).__ilwirMonetagEnabled = enabled;
    if (!enabled) { removeInjectedTag(); return; }
    const install = () => {
      if (!["/", "/play"].includes(window.location.pathname) || getAdsConsent() !== "granted") {
        removeInjectedTag();
        return;
      }
      if (document.querySelector('script[data-zone="12322236"]')) return;
      const headLoader = (window as MonetagWindow).__ilwirLoadMonetagVignette;
      if (typeof headLoader === "function" && headLoader()) return;
      // Exact publisher-supplied Vignette tag; never a push or popunder tag.
      (function (s: HTMLScriptElement) {
        s.dataset.zone = MONETAG_ZONE;
        s.src = MONETAG_VIGNETTE_SRC;
      })(document.head.appendChild(document.createElement("script")));
    };
    install();
    const consentChanged = () => install();
    window.addEventListener("ilwir:ads-consent", consentChanged);
    return () => {
      window.removeEventListener("ilwir:ads-consent", consentChanged);
      removeInjectedTag();
      (window as MonetagWindow).__ilwirMonetagEnabled = false;
    };
  }, [enabled]);
  return null;
}
