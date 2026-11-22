/**
 * Spec036 R255: approved HilltopAds MultiTag Banner, automatically requested
 * inside a popup-restricted sandbox when an enabled network has ad consent.
 * A blank/unfilled ad slot collapses, and no click/test parameter is needed.
 * Vendor's default Popup is deliberately not authorized.
 */
import { useEffect, useRef, useState } from "react";
import { getAdsConsent } from "./AdSenseLoader";

export const HILLTOP_ZONE_ID = "7648581";
export const HILLTOP_ZONE_NAME = "firstbox";
export const HILLTOP_ZONE_URL =
  "https://massivesalad.com/bkXMV.sHd-Gwle0BY/WHcU/Qe/mG9EuqZSULlFkYPCTxcG2qNTDZg-1JOODzEMtNNGzIYs0sO/DTUJ4gNqQz";

/** Exact owner-supplied dynamic loader, isolated in a sandbox document. */
export const HILLTOP_SANDBOX_DOCUMENT = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1"></head>',
  '<body style="margin:0;padding:0;max-width:300px;min-height:250px;overflow:hidden">',
  '<script>(function(aot){',
  'var d=document,s=d.createElement("script"),l=d.currentScript||d.scripts[d.scripts.length-1];',
  's.settings=aot||{};',
  's.src="https://massivesalad.com/bkXMV.sHd-Gwle0BY/WHcU/Qe/mG9EuqZSULlFkYPCTxcG2qNTDZg-1JOODzEMtNNGzIYs0sO/DTUJ4gNqQz";',
  's.async=true;',
  's.referrerPolicy="no-referrer-when-downgrade";',
  'l.parentNode.insertBefore(s,l);',
  '})({});</script>',
  // Only public ad elements, not internal scripts, trigger visible placement.
  '<script>(function(){',
  'var obs=new MutationObserver(function(){',
  'if(Array.from(document.body.querySelectorAll("iframe,img,video,object")).some(function(el){',
  'var r=el.getBoundingClientRect(),s=getComputedStyle(el);',
  'return r.width>=250&&r.height>=90&&s.visibility!=="hidden"&&s.display!=="none";',
  '}))',
  'parent.postMessage({ilwirHilltopBanner:"7648581"},"*");',
  '});obs.observe(document.body,{childList:true,subtree:true});',
  '})();</script></body></html>',
].join("");

/**
 * Live HilltopAds in-page MultiTag banner: popup/navigation privileges remain
 * forbidden because its default configuration includes a popup. The iframe
 * requests a real vendor creative automatically after consent; blank no-fill
 * frames are visually collapsed without fake ad cards.
 */
export function HilltopAdsLiveBanner({ enabled, paddingX = 24 }: {
  enabled: boolean;
  paddingX?: number;
}) {
  const [consented, setConsented] = useState(false);
  const [filled, setFilled] = useState(false);
  useEffect(() => { if (!enabled) setFilled(false); }, [enabled]);
  const frameRef = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    setConsented(getAdsConsent() === "granted");
    const onConsent = () => setConsented(getAdsConsent() === "granted");
    window.addEventListener("ilwir:ads-consent", onConsent);
    return () => window.removeEventListener("ilwir:ads-consent", onConsent);
  }, []);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frameRef.current?.contentWindow) return;
      if (e.data?.ilwirHilltopBanner === HILLTOP_ZONE_ID) setFilled(true);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  if (!enabled || !consented) return null;
  return (
    <div data-testid="hilltopads-live-slot" data-provider="hilltopads"
      data-fill={filled ? "detected" : "pending"}
      className={`relative isolate mx-auto w-full max-w-[336px] transition-[height,opacity,box-shadow] duration-200
        ${filled
          ? "rounded-[24px] border border-[#a98b4f]/50 bg-[radial-gradient(ellipse_at_50%_0%,rgba(42,123,94,0.24),rgba(4,12,11,0.98)_75%)] shadow-[0_18px_45px_-25px_rgba(7,122,88,0.5),inset_0_1px_0_rgba(237,202,121,0.28)]"
          : "border-transparent bg-transparent"}`}
      style={{ boxSizing: "border-box", paddingInline: Math.min(paddingX, 12),
        height: filled ? 276 : 0, marginBottom: filled ? 20 : 0, overflow: "hidden" }}>
      <iframe
        ref={frameRef}
        title="HilltopAds advertisement"
        data-testid="hilltopads-live-frame"
        sandbox="allow-scripts"
        referrerPolicy="strict-origin-when-cross-origin"
        loading="eager"
        srcDoc={HILLTOP_SANDBOX_DOCUMENT}
        width={300}
        height={250}
        className="absolute left-1/2 top-3 -translate-x-1/2 overflow-hidden rounded-xl border-0 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
      />
    </div>
  );
}
