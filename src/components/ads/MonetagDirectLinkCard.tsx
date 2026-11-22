/**
 * Spec036 R260 — Monetag Direct Link, zone 12323822.
 * This is real user-initiated monetization inventory, but NOT an advertiser
 * supplied display banner or image creative. Never programmatically click,
 * preload, iframe, intercept site navigation, or pretend that link impressions
 * were served. One placement per eligible page, and only after user consent.
 */
import { useEffect, useState } from "react";
import { getAdsConsent } from "./AdSenseLoader";

export const MONETAG_DIRECT_LINK = "https://uplcm.com/4/12323822";

export function isMonetagPublicFooterRoute(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "").toLowerCase() || "/";
  return path === "/" || path === "/play" || path === "/sessions" ||
    path === "/discover" || path === "/clubs" || path === "/tournaments" ||
    path === "/blog";
}

export function MonetagDirectLinkCard({
  enabled, placement = "footer",
}: {
  enabled: boolean;
  placement?: "footer" | "review";
}) {
  const [consented, setConsented] = useState(false);
  useEffect(() => {
    const refresh = () => setConsented(getAdsConsent() === "granted");
    refresh();
    window.addEventListener("ilwir:ads-consent", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("ilwir:ads-consent", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  if (!enabled || !consented) return null;
  return (
    <aside data-testid="monetag-directlink-placement" data-placement={placement}
      aria-label="Sponsored link"
      className={placement === "review" ? "mb-6 w-full" : "mx-auto mt-6 w-full max-w-5xl px-4"}>
      <a href={MONETAG_DIRECT_LINK}
        target="_blank" rel="sponsored noopener noreferrer"
        data-monetag-zone="12323822"
        className="group relative mx-auto flex min-h-28 w-full max-w-[480px] flex-col justify-center overflow-hidden rounded-2xl border border-gold/30 bg-gradient-to-br from-emerald-950 via-background to-amber-950/30 px-5 py-4 text-pearl shadow-[0_12px_38px_-26px_rgba(212,175,55,0.35)] transition hover:border-gold/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400">
        <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold/90">Sponsored link</span>
        <strong className="mt-1 font-display text-base font-semibold">Explore offers from our advertising partner</strong>
        <span className="mt-2 text-xs font-medium text-emerald-300 group-hover:text-emerald-200">
          View sponsored offers <span aria-hidden="true">↗</span>
        </span>
      </a>
    </aside>
  );
}
