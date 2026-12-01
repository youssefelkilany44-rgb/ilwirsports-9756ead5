import { useEffect } from "react";
import { isWorshipContext } from "@/lib/worship-privacy";

/**
 * R165b — TikTok Pixel Loader (`analytics.tiktok.com` / `window.ttq`).
 *
 * Mounted ONLY on commerce/ad-eligible routes (never on `/deen`, worship,
 * admin, chat, or settings routes). Loads cleanly when `VITE_TIKTOK_PIXEL_ID`
 * is set; safe no-op otherwise.
 */
export function TikTokPixelLoader() {
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (isWorshipContext(window.location.pathname)) return;
    const pixelId = (import.meta.env.VITE_TIKTOK_PIXEL_ID as string | undefined)?.trim();
    if (!pixelId) return;
    const w = window as any;
    if (w.__ilwirTikTokLoaded) return;
    w.__ilwirTikTokLoaded = true;

    (function (win: any, doc: Document, ttqName: string) {
      win.TiktokAnalyticsObject = ttqName;
      const ttq = (win[ttqName] = win[ttqName] || []);
      ttq.methods = [
        "page",
        "track",
        "identify",
        "instances",
        "debug",
        "on",
        "off",
        "once",
        "ready",
        "alias",
        "group",
        "enableCookie",
        "disableCookie",
      ];
      ttq.setAndDefer = function (t: any, e: string) {
        t[e] = function (...args: unknown[]) {
          t.push([e, ...args]);
        };
      };
      for (let i = 0; i < ttq.methods.length; i++) {
        ttq.setAndDefer(ttq, ttq.methods[i]);
      }
      ttq.load = function (e: string) {
        const s = doc.createElement("script");
        s.type = "text/javascript";
        s.async = true;
        s.src = `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(e)}&lib=${ttqName}`;
        const first = doc.getElementsByTagName("script")[0];
        first?.parentNode?.insertBefore(s, first);
      };
      ttq.load(pixelId);
      ttq.page();
    })(w, document, "ttq");
  }, []);

  return null;
}
