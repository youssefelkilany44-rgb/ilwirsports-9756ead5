/**
 * Spec036 R263 — owner's dedicated Adcash Display 336×280 placement. NOT AutoTag.
 * AutoTag zone czvp8ttfqo rotates pop-under, interstitial,
 * in-page push, and slider; cannot serve owner Display 12481058.
 * Adcash officially documents aclib.runBanner({ zoneId, renderIn }).
 * Run only after account/site approval, admin serving toggle,
 * exact dedicated Display zone ID, and explicit visitor consent.
 */
import { useEffect, useId, useRef, useState } from "react";
import { getAdsConsent } from "./AdSenseLoader";
import { parseAdcashDisplayZoneId } from "@/lib/ad-provider";

export const ADCASH_OWNER_DISPLAY_ZONE = "12481058";
export const ADCASH_DISPLAY_SIZE = { width: 336, height: 280 } as const;
const ADCASH_LIBRARY_URL = "https://acscdn.com/script/aclib.js";
export function isAdcashDisplayEligibleRoute(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  return ["/", "/play", "/sessions", "/clubs", "/discover", "/tournaments", "/blog"].includes(path);
}

type AdcashLibrary = {
  runBanner?: (options: { zoneId: string; renderIn: string }) => void;
};
type AdcashWindow = Window & { aclib?: AdcashLibrary };

export function AdcashDisplaySlot({ enabled, zoneId, placement = "footer" }: {
  enabled: boolean;
  zoneId: string | null | undefined;
  placement?: "footer" | "review";
}) {
  const [consented, setConsented] = useState(false);
  const [hasCreative, setHasCreative] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const uniqueId = useId().replace(/:/g, "");
  const actualZone = parseAdcashDisplayZoneId(zoneId);
  useEffect(() => {
    const update = () => setConsented(getAdsConsent() === "granted");
    update();
    window.addEventListener("ilwir:ads-consent", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("ilwir:ads-consent", update);
      window.removeEventListener("storage", update);
    };
  }, []);
  useEffect(() => {
    const target = frameRef.current;
    if (!enabled || !consented || !actualZone || !target) {
      setHasCreative(false);
      return;
    }
    const detect = () => {
      const creative = Array.from(target.querySelectorAll("iframe,img,video,object")).some((element) => {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return box.width >= 200 && box.height >= 75 &&
          style.display !== "none" && style.visibility !== "hidden";
      });
      setHasCreative(creative);
    };
    const observer = new MutationObserver(() => requestAnimationFrame(detect));
    observer.observe(target, { childList: true, subtree: true });
    const id = target.id;
    let active = true;
    const run = () => {
      if (!active || !target.isConnected || !id) return;
      try {
        (window as AdcashWindow).aclib?.runBanner?.({ zoneId: actualZone, renderIn: `#${id}` });
      } catch (err) {
        console.warn("[adcash] display render failed", err);
      }
    };
    const existing = document.getElementById("aclib") as HTMLScriptElement | null;
    if ((window as AdcashWindow).aclib?.runBanner) {
      run();
    } else if (existing) {
      existing.addEventListener("load", run, { once: true });
    } else {
      const script = document.createElement("script");
      script.id = "aclib";
      script.async = true;
      script.src = ADCASH_LIBRARY_URL;
      script.addEventListener("load", run, { once: true });
      document.head.appendChild(script);
    }
    return () => {
      active = false;
      observer.disconnect();
      setHasCreative(false);
      // A dedicated Display zone is rendered within target; removing the
      // component removes its creative. Vendor does not expose teardown API.
      target.replaceChildren();
    };
  }, [enabled, consented, actualZone]);

  if (!enabled || !consented || !actualZone) return null;
  return (
    <aside data-testid="adcash-display-slot" data-placement={placement}
      aria-label="Sponsored display advertisement"
      className="mx-auto w-full max-w-[336px]"
      data-ad-size="336x280" data-zone-id={actualZone}
      style={{ height: hasCreative ? "auto" : 0, overflow: "hidden" }}>
      <div ref={frameRef}
        id={`ilwir-adcash-${placement}-${uniqueId}`}
        className="mx-auto flex min-h-0 w-full max-w-[336px] items-center justify-center" />
    </aside>
  );
}
