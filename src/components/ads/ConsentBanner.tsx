import { useEffect, useState } from "react";
import { setAdsConsent } from "@/components/ads/AdSenseLoader";
import { adsEnabled } from "@/lib/ads-config";

const SEEN_KEY = "ilwir.ads_consent_seen";

/**
 * First-run ads consent banner (GDPR/PDPA choice surface).
 *
 * Consent state previously lived only in Settings — a first-time visitor
 * never saw a choice, so EEA/UK users got no affirmative prompt (the
 * fail-closed "denied" default kept it policy-safe but choice-less).
 * This banner shows ONCE when no stored choice exists, writes via the
 * canonical setAdsConsent path (localStorage + Consent Mode v2 update +
 * event), and never reappears. Worship/transactional surfaces are already
 * ad-free by route guards, so the banner itself carries no ad.
 */
export function ConsentBanner() {
  // ADS_ENABLED=false (owner decision 2026-09-19): no consent banner is shown
  // anywhere, because no ad is ever served to ask consent for. Guarded at the
  // mount site too, so this is belt-and-braces against a stray mount.
  if (!adsEnabled()) return null;

  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(SEEN_KEY)) return;
      // Only prompt where ads can actually serve — never on worship,
      // transactional, or private surfaces.
      const p = window.location.pathname;
      if (
        p.startsWith("/checkout") ||
        p.startsWith("/cart") ||
        p.startsWith("/orders") ||
        p.startsWith("/chats") ||
        p.startsWith("/settings") ||
        p.startsWith("/membership") ||
        p.startsWith("/payment") ||
        p.startsWith("/admin") ||
        p.startsWith("/auth") ||
        p === "/login" ||
        p === "/onboarding"
      ) {
        return;
      }
      setVisible(true);
    } catch {
      /* storage unavailable — stay silent, consent stays denied */
    }
  }, []);

  if (!visible) return null;

  const choose = (next: "granted" | "denied") => {
    try {
      setAdsConsent(next);
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* noop */
    }
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Advertising consent"
      className="fixed inset-x-3 bottom-3 z-[90] rounded-2xl border border-border bg-card p-4 shadow-xl"
    >
      <p className="text-sm font-semibold text-pearl">Ads help keep ILWIR free</p>
      <p className="mt-1 text-[12px] leading-relaxed text-mist">
        Allow personalised ads, or continue with non-personalised ads only. You can change
        this anytime in Settings.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => choose("denied")}
          className="flex-1 rounded-full border border-border bg-background px-3 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-pearl"
        >
          Essential only
        </button>
        <button
          type="button"
          onClick={() => choose("granted")}
          className="flex-1 rounded-full bg-pearl px-3 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx"
        >
          Allow all
        </button>
      </div>
    </div>
  );
}
