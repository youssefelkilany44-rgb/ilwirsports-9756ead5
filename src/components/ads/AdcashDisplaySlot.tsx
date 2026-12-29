/**
 * Spec036 R263 — owner's dedicated Adcash Display 336×280 placement. NOT AutoTag.
 * AutoTag zone czvp8ttfqo rotates pop-under, interstitial,
 * in-page push, and slider; cannot serve owner Display 12481058.
 * Adcash officially documents aclib.runBanner({ zoneId, renderIn }).
 * Run only after account/site approval, admin serving toggle,
 * exact dedicated Display zone ID, and visitor preference/policy gate.
 * MY-only approved inline display may be offered by default without treating
 * the absence of a choice as a consent grant for tracking or other publishers.
 */
import { useContext, useEffect, useId, useRef, useState } from "react";
import { getStoredAdsChoice } from "./AdSenseLoader";
import { AdRegionContext } from "./AdRegionContext";
import { mayServeApprovedInlineDisplay } from "@/lib/publisher-display-policy";
import { parseAdcashDisplayZoneId } from "@/lib/ad-provider";
import { runAfterWindowLoad } from "@/lib/defer-third-party";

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
  const edgeCountry = useContext(AdRegionContext);
  const [displayPermitted, setDisplayPermitted] = useState(false);
  const [hasCreative, setHasCreative] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [scale, setScale] = useState(1);
  const frameRef = useRef<HTMLDivElement>(null);
  const uniqueId = useId().replace(/:/g, "");
  const actualZone = parseAdcashDisplayZoneId(zoneId);
  useEffect(() => {
    // Preserve the provider's native 336x280 creative at every viewport size.
    // Scale the rendered unit on narrow phones instead of clipping its CTA.
    const update = () => setScale(Math.min(1, Math.max(0.65, (window.innerWidth - 48) / ADCASH_DISPLAY_SIZE.width)));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  useEffect(() => {
    const update = () => setDisplayPermitted(mayServeApprovedInlineDisplay(getStoredAdsChoice(), edgeCountry));
    update();
    window.addEventListener("ilwir:ads-consent", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("ilwir:ads-consent", update);
      window.removeEventListener("storage", update);
    };
  }, [edgeCountry]);
  useEffect(() => {
    const target = frameRef.current;
    if (!enabled || !displayPermitted || !actualZone || !target) {
      setHasCreative(false);
      setIsLoading(false);
      return;
    }
    // Adcash may skip a 0px/hidden target. Reserve a native-size display
    // footprint only while the script is attempting its first real fill.
    // Collapse after a bounded no-fill timeout, never manufacture an ad.
    setIsLoading(true);
    setHasCreative(false);
    const detect = () => {
      const creative = Array.from(target.querySelectorAll("iframe,img,video,object")).some((element) => {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return box.width >= 200 && box.height >= 75 &&
          style.display !== "none" && style.visibility !== "hidden";
      });
      setHasCreative(creative);
      if (creative) setIsLoading(false);
    };
    const observer = new MutationObserver(() => requestAnimationFrame(detect));
    observer.observe(target, { childList: true, subtree: true });
    const timeoutId = window.setTimeout(() => {
      detect();
      setIsLoading(false);
    }, 12000);
    const id = target.id;
    let active = true;
    let existing: HTMLScriptElement | null = null;
    const run = () => {
      if (!active || !target.isConnected || !id) return;
      try {
        (window as AdcashWindow).aclib?.runBanner?.({ zoneId: actualZone, renderIn: `#${id}` });
      } catch (err) {
        setIsLoading(false);
        console.warn("[adcash] display render failed", err);
      }
    };
    const onLibraryError = () => {
      setIsLoading(false);
      console.warn("[adcash] Display library unavailable; check browser blocking, CSP, or zone review");
    };
    const start = () => {
      if (!active) return;
      existing = document.getElementById("aclib") as HTMLScriptElement | null;
      if ((window as AdcashWindow).aclib?.runBanner) {
        run();
      } else if (existing) {
        existing.addEventListener("load", run, { once: true });
        existing.addEventListener("error", onLibraryError, { once: true });
      } else {
        const script = document.createElement("script");
        script.id = "aclib";
        script.async = true;
        script.src = ADCASH_LIBRARY_URL;
        script.addEventListener("load", run, { once: true });
        script.addEventListener("error", onLibraryError, { once: true });
        document.head.appendChild(script);
      }
    };
    // Third-party ad library is fetched only after the page has loaded, so a
    // slow acscdn/yamaexchange never delays the window load event on cold visits.
    const cancelDefer = runAfterWindowLoad(start, 1200);
    return () => {
      active = false;
      cancelDefer();
      window.clearTimeout(timeoutId);
      existing?.removeEventListener("load", run);
      existing?.removeEventListener("error", onLibraryError);
      observer.disconnect();
      setHasCreative(false);
      setIsLoading(false);
      // A dedicated Display zone is rendered within target; removing the
      // component removes its creative. Vendor does not expose teardown API.
      target.replaceChildren();
    };
  }, [enabled, displayPermitted, actualZone]);

  if (!enabled || !displayPermitted || !actualZone) return null;
  return (
    <aside data-testid="adcash-display-slot" data-placement={placement}
      aria-label="Sponsored display advertisement"
      className={`relative isolate mx-auto w-full max-w-[360px] transition-[height,opacity,box-shadow] duration-200
        ${hasCreative
          ? "rounded-[24px] border border-[#a98b4f]/50 bg-[radial-gradient(ellipse_at_50%_0%,rgba(42,123,94,0.24),rgba(4,12,11,0.98)_75%)] shadow-[0_18px_45px_-25px_rgba(7,122,88,0.5),inset_0_1px_0_rgba(237,202,121,0.28)]"
          : "border-transparent bg-transparent"}`}
      data-ad-size="336x280" data-zone-id={actualZone}
      data-ad-status={hasCreative ? "filled" : isLoading ? "loading" : "empty"}
      style={{
        // Keep the vendor's native creative measurable during its first request;
        // an actual no-fill automatically collapses the box after 12 seconds.
        height: hasCreative || isLoading ? ADCASH_DISPLAY_SIZE.height * scale + 24 : 0,
        overflow: "hidden",
      }}>
      <div ref={frameRef}
        id={`ilwir-adcash-${placement}-${uniqueId}`}
        className="absolute left-1/2 top-3 flex min-h-[280px] w-[336px] items-center justify-center overflow-hidden rounded-xl shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        style={{ transform: `translateX(-50%) scale(${scale})`, transformOrigin: "top center" }} />
    </aside>
  );
}
