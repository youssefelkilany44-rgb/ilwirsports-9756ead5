import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { isWorshipContext } from "@/lib/worship-privacy";
import { getAdsConsent } from "@/components/ads/AdSenseLoader";
import { getPublicAdPixels } from "@/lib/ad-tracking-settings.functions";

/**
 * R165b + R166 — TikTok Pixel Loader (`analytics.tiktok.com` / `window.ttq`).
 *
 * Mounted ONLY on commerce/ad-eligible routes (never on `/deen`, worship,
 * admin, chat, or settings routes). Gated on `getAdsConsent() === "granted"`
 * identically to `MetaPixelLoader`, reading DB `store_settings.tiktok_pixel_id`
 * with `VITE_TIKTOK_PIXEL_ID` fallback.
 */
export function TikTokPixelLoader({ pixelId: propPixelId }: { pixelId?: string | null } = {}) {
  const fetchPixels = useServerFn(getPublicAdPixels);
  const { data: pixels } = useQuery({
    queryKey: ["public-ad-pixels"],
    queryFn: () => fetchPixels(),
    staleTime: 5 * 60_000,
    enabled: typeof window !== "undefined" && !isWorshipContext(window.location.pathname),
  });
  const resolvedPixelId = String(
    propPixelId || pixels?.tiktok_pixel_id || import.meta.env.VITE_TIKTOK_PIXEL_ID || "",
  ).trim();

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (isWorshipContext(window.location.pathname)) return;
    const pixelId = resolvedPixelId;
    if (!pixelId) return;

    const w = window as any;
    const remove = () => {
      document.querySelector('script[data-ilwir-tiktok-pixel="1"]')?.remove();
      if (w.__ilwirTikTokLoaded) delete w.__ilwirTikTokLoaded;
    };

    const inject = () => {
      if (getAdsConsent() !== "granted") return;
      if (isWorshipContext(window.location.pathname)) return;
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
        ttq.load = function (id: string) {
          const s = doc.createElement("script");
          s.type = "text/javascript";
          s.async = true;
          s.dataset.ilwirTiktokPixel = "1";
          s.src = `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(id)}&lib=${ttqName}`;
          const first = doc.getElementsByTagName("script")[0];
          first?.parentNode?.insertBefore(s, first);
        };
        ttq.load(pixelId);
        ttq.page();
      })(w, document, "ttq");
    };

    if (getAdsConsent() === "granted") inject();
    const onConsent = (event: Event) => {
      const next = (event as CustomEvent<"granted" | "denied">).detail;
      if (next === "granted") inject();
      else remove();
    };
    window.addEventListener("ilwir:ads-consent", onConsent);
    return () => {
      window.removeEventListener("ilwir:ads-consent", onConsent);
      remove();
    };
  }, [resolvedPixelId]);

  return null;
}
