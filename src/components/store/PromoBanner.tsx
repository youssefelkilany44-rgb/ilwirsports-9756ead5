/**
 * Sitewide store promo banner — obsidian / gold / emerald.
 * - Only renders when a real banner is active AND within its window
 *   (server row policy already enforces both — client re-checks).
 * - Feature-flagged via `feature_flags.store_promo_banner` so it doubles
 *   as an on/off + A/B mechanism.
 * - Dismissible per-user (localStorage keyed by banner id).
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { X, ArrowRight, Megaphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { getStoreOffersPublic, logPromoBannerEvent } from "@/lib/store-offers.functions";
import { STORE_OFFERS_KEY } from "@/lib/store-offers-key";
import { isBannerLive, type PromoBanner as PromoBannerT } from "@/lib/store-offers";

const FLAG_KEY = "store_promo_banner";
const DISMISS_PREFIX = "ilwir.promo.dismissed.";

export function PromoBanner() {
  const { t } = useI18n();
  const fetchOffers = useServerFn(getStoreOffersPublic);
  const logEvent = useServerFn(logPromoBannerEvent);
  const [flagOn, setFlagOn] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [loggedImpressionFor, setLoggedImpressionFor] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("feature_flags")
        .select("enabled")
        .eq("key", FLAG_KEY)
        .maybeSingle();
      if (cancelled) return;
      // Default-on if the row is missing; explicit `false` disables.
      setFlagOn(!error && (data ? !!data.enabled : true));
    })().catch(() => { /* Optional promotion must not break navigation. */ });
    return () => {
      cancelled = true;
    };
  }, []);

  // STORE_OFFERS_KEY is shared with Cart: one key, one request for the same
  // getStoreOffersPublic payload (see store-offers-key contract test).
  const { data, isError } = useQuery({
    queryKey: STORE_OFFERS_KEY,
    queryFn: () => fetchOffers(),
    staleTime: 60_000,
    enabled: flagOn,
    retry: false,
    throwOnError: false,
    meta: { errorHandledLocally: true },
  });

  const banner: PromoBannerT | null = data?.banner ?? null;
  const live = banner && isBannerLive(banner);

  useEffect(() => {
    if (!banner) return;
    try {
      setDismissed(window.localStorage.getItem(DISMISS_PREFIX + banner.id));
    } catch {
      /* noop */
    }
  }, [banner]);

  // Fire one impression per banner per mount (best-effort).
  useEffect(() => {
    if (!banner || !live || dismissed === "1") return;
    if (loggedImpressionFor === banner.id) return;
    setLoggedImpressionFor(banner.id);
    try {
      void logEvent({ data: { banner_id: banner.id, event: "impression" } }).catch(() => undefined);
    } catch {
      /* noop */
    }
  }, [banner, live, dismissed, loggedImpressionFor, logEvent]);

  if (isError || !flagOn || !banner || !live || dismissed === "1") return null;

  const palette =
    banner.variant === "gold"
      ? "from-gold/20 via-amber-400/10 to-transparent border-gold/50 text-pearl"
      : banner.variant === "emerald"
        ? "from-emerald-500/20 via-emerald-400/10 to-transparent border-emerald-400/40 text-pearl"
        : "from-onyx via-onyx/80 to-transparent border-gold/25 text-pearl";

  const dismiss = () => {
    if (!banner.dismissible) return;
    try {
      window.localStorage.setItem(DISMISS_PREFIX + banner.id, "1");
    } catch {
      /* noop */
    }
    setDismissed("1");
  };

  return (
    <div
      role="region"
       aria-label={t("store.promo.regionAria")}
      className={`relative border-b bg-gradient-to-r ${palette}`}
    >
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2 text-[12px] md:text-[13px]">
        <Megaphone className="h-3.5 w-3.5 text-gold" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{banner.headline}</p>
          {banner.subtext && <p className="truncate text-[11px] text-mist">{banner.subtext}</p>}
        </div>
        {banner.link_url && (
          <a
            href={banner.link_url}
            onClick={() => {
              try {
                logEvent({ data: { banner_id: banner.id, event: "click" } });
              } catch {
                /* noop */
              }
            }}
            className="inline-flex min-h-11 items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold hover:bg-gold/20"
          >
             {banner.link_label ?? t("store.promo.seeMore")}
            <ArrowRight className="h-3 w-3" />
          </a>
        )}
        {banner.dismissible && (
          <button
            onClick={dismiss}
             aria-label={t("store.promo.dismiss")}
            className="grid h-11 w-11 place-items-center rounded-full text-mist hover:bg-white/5 hover:text-pearl"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
