/**
 * Spec036 R260 — Monetag Direct Link, zone 12323822.
 * This is real user-initiated monetization inventory, but NOT an advertiser
 * supplied display banner. The graphical banner is our own neutral creative,
 * which Monetag explicitly permits for its Direct Link format. Never programmatically click,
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
    path === "/blog" || path === "/chats" || path === "/profile";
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
      className={placement === "review" ? "mb-6 w-full" : "mx-auto mt-3 w-full max-w-5xl px-4"}>
      <a href={MONETAG_DIRECT_LINK}
        target="_blank" rel="sponsored noopener noreferrer"
        data-monetag-zone="12323822"
        aria-label="Sponsored advertisement: discover offers on a separate website"
        className="group relative mx-auto block w-full max-w-[480px] overflow-hidden rounded-[20px] border border-gold/35 bg-[#061913] shadow-[0_14px_44px_-25px_rgba(50,177,129,0.32)] transition duration-200 hover:-translate-y-0.5 hover:border-gold/75 hover:shadow-[0_16px_45px_-24px_rgba(218,177,96,0.48)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400">
        <img
          src="/ads/monetag-discover-banner.svg"
          alt="Sponsored: Discover more. Explore offers from our advertising partner."
          width={480}
          height={260}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full"
        />
      </a>
    </aside>
  );
}
