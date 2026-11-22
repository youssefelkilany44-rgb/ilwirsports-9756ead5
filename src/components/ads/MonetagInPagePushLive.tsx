/**
 * Spec036 R260 — owner-supplied Monetag In-Page Push zone 12323815.
 * Provider specifies head insertion and owns the resulting notification UI.
 * It does not fill a fixed rectangle, so do NOT surround it with a fake card.
 * Limited to public /play, explicit account serving confirmation and consent.
 * Third-party scripts lack a reliable teardown SDK; never run on private routes.
 */
import { useEffect } from "react";
import { getAdsConsent } from "./AdSenseLoader";
export const MONETAG_IPP_ZONE = "12323815";
export const MONETAG_IPP_SRC = "https://al5sm.com/tag.min.js";

export function MonetagInPagePushLive({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    const remove = () => {
      document.querySelectorAll('script[data-zone="12323815"]').forEach((script) => script.remove());
    };
    const install = () => {
      if (!enabled || window.location.pathname !== "/play" || getAdsConsent() !== "granted") {
        remove();
        return;
      }
      if (document.querySelector('script[data-zone="12323815"]')) return;
      const script = document.createElement("script");
      script.dataset.zone = MONETAG_IPP_ZONE;
      script.src = MONETAG_IPP_SRC;
      script.async = true;
      script.referrerPolicy = "no-referrer-when-downgrade";
      document.head.appendChild(script);
    };
    install();
    window.addEventListener("ilwir:ads-consent", install);
    return () => {
      window.removeEventListener("ilwir:ads-consent", install);
      remove();
    };
  }, [enabled]);
  return null;
}
