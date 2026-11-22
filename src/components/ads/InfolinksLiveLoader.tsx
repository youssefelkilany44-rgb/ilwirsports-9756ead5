/**
 * Live Infolinks publisher runtime. Only executes after real account approval,
 * the admin serving toggle and recorded visitor consent. The site can keep
 * its verification identity during approval without loading ad creatives.
 */
import { useEffect } from "react";
import { getAdsConsent } from "./AdSenseLoader";

type InfolinksWindow = Window & {
  infolinks_pid?: number;
  infolinks_wsid?: number;
  __ilwirInfolinksLoaded?: boolean;
};
const SCRIPT_URL = "https://resources.infolinks.com/js/infolinks_main.js";
export function InfolinksLiveLoader({ active, pid }: {
  active: boolean;
  pid: number | null;
}) {
  useEffect(() => {
    const sync = () => {
      const allowed = active && pid !== null &&
        window.location.pathname === "/play" &&
        getAdsConsent() === "granted";
      const script = document.querySelector<HTMLScriptElement>(
        'script[src*="resources.infolinks.com/js/infolinks_main.js"]',
      );
      if (!allowed) {
        script?.remove();
        return;
      }
      if (script) return;
      const owner = window as InfolinksWindow;
      owner.infolinks_pid = pid!;
      owner.infolinks_wsid = 0;
      owner.__ilwirInfolinksLoaded = true;
      const element = document.createElement("script");
      element.async = true;
      element.src = SCRIPT_URL;
      element.dataset.ilwirInfolinksLive = "1";
      document.body.appendChild(element);
    };
    sync();
    window.addEventListener("ilwir:ads-consent", sync);
    return () => {
      window.removeEventListener("ilwir:ads-consent", sync);
      document.querySelector('script[data-ilwir-infolinks-live="1"]')?.remove();
    };
  }, [active, pid]);
  return null;
}
