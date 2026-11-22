import { useContext, useEffect, useRef, useState } from "react";
import { AdProviderContext } from "./AdProviderContext";
import { useRouter } from "@tanstack/react-router";
import { getAdsConsent } from "./AdSenseLoader";
import { adsEnabled } from "@/lib/ads-config";
import { ezoicMayServe, type AdProvider } from "@/lib/ad-provider";
import { isAdForbiddenRoute } from "@/lib/worship-privacy";
import { isPublicReviewReaderPath } from "@/lib/article-review-ads";

type AdSlotProps = {
  /** Horizontal padding override (e.g. 24 to match a page's section padding). */
  paddingX?: number;
  className?: string;
  /** Optional runtime override (e.g. admin-configured slot ID from play_page_config). */
  slotId?: string;
  /** Only for an SSR-approved full public article on a review reading page. */
  allowPublicReviewArticle?: boolean;
  provider?: AdProvider;
  ezoicPlaceholderId?: number | null;
  ezoicApproved?: boolean;
  ezoicServingEnabled?: boolean;
};

const DEFAULT_AD_SLOT_ID: string = "REPLACE_WITH_REAL_SLOT_ID";
function isRealSlot(id: string | undefined | null): boolean {
  const s = typeof id === "string" ? id.trim() : "";
  if (!s) return false;
  if (s === DEFAULT_AD_SLOT_ID) return false;
  if (s.startsWith("REPLACE_")) return false;
  return true;
}

function isDebugEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if ((window as any).__ilwirAdDebug === true) return true;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("adDebug") === "1") return true;
    return window.localStorage?.getItem("ilwir:adDebug") === "1";
  } catch {
    return false;
  }
}

function debugLog(where: string, payload: Record<string, unknown>) {
  if (!isDebugEnabled()) return;

  console.log(`[AdSlot:${where}]`, payload);
}

/**
 * Spec 023 indexing (AdSense safety): a session story that is not indexable
 * (thin, pending, private or cancelled) is noindex, so it must carry no ad unit.
 * The root shell mounts AdSlot on every route; the article route's loader data
 * is the only per-page signal, so AdSlot reads it from the active route matches.
 */
export function isNoindexSessionStoryMatch(
  matches: ReadonlyArray<{ routeId?: string; loaderData?: unknown }>,
): boolean {
  return matches.some((match) => {
    if (match.routeId !== "/blog/$slug") return false;
    const data = match.loaderData as { is_session_article_noindex?: unknown } | undefined;
    return data?.is_session_article_noindex === true;
  });
}

function PlaceholderCard({
  paddingX,
  className,
  state,
  debug,
}: {
  paddingX?: number;
  className?: string;
  state: string;
  debug: boolean;
}) {
  const wrapperStyle: React.CSSProperties = {
    paddingLeft: paddingX,
    paddingRight: paddingX,
    paddingTop: 20,
    paddingBottom: 20,
    width: "100%",
    boxSizing: "border-box",
    display: "flex",
    justifyContent: "center",
  };

  const cardStyle: React.CSSProperties = {
    position: "relative",
    width: "100%",
    maxWidth: 480,
    minHeight: 110,
    height: 120,
    borderRadius: 20,
    boxSizing: "border-box",
    overflow: "hidden",
    background: "linear-gradient(135deg, #000 0%, #031a0a 50%, #000 100%)",
    border: "1px solid rgba(212, 175, 55, 0.28)",
    boxShadow:
      "0 8px 32px rgba(0,0,0,0.5), 0 0 0 1px rgba(16,185,129,0.08) inset, 0 0 24px rgba(16,185,129,0.08)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  const glowStyle: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    background: "radial-gradient(circle at 50% 50%, rgba(16,185,129,0.12) 0%, transparent 70%)",
    pointerEvents: "none",
  };

  const shimmerStyle: React.CSSProperties = {
    position: "absolute",
    top: 0,
    left: "-60%",
    width: "40%",
    height: "100%",
    background:
      "linear-gradient(120deg, transparent 0%, rgba(255,255,255,0.06) 50%, transparent 100%)",
    animation: "ilwirAdShimmer 3.6s ease-in-out infinite",
    pointerEvents: "none",
  };

  const markStyle: React.CSSProperties = {
    position: "relative",
    fontFamily: '"Space Grotesk", sans-serif',
    fontWeight: 800,
    fontSize: "1.05rem",
    letterSpacing: "0.42em",
    color: "rgba(255,255,255,0.92)",
    textShadow: "0 0 18px rgba(212,175,55,0.35)",
  };

  const dotStyle: React.CSSProperties = {
    display: "inline-block",
    width: 5,
    height: 5,
    borderRadius: 999,
    background: "#d4af37",
    boxShadow: "0 0 10px rgba(212,175,55,0.9)",
    margin: "0 10px",
    verticalAlign: "middle",
  };

  return (
    <div className={className} style={wrapperStyle} data-adslot-state={state}>
      <style>{`@keyframes ilwirAdShimmer { 0% { transform: translateX(0); } 100% { transform: translateX(420%); } }`}</style>
      <div style={cardStyle}>
        <div style={glowStyle} aria-hidden />
        <div style={shimmerStyle} aria-hidden />
        <div style={markStyle}>
          ILWIR
          <span style={dotStyle} aria-hidden />
          SPORTS
        </div>
        {debug && (
          <div
            style={{
              position: "absolute",
              bottom: 6,
              right: 10,
              fontSize: "0.6rem",
              opacity: 0.5,
              color: "#fff",
            }}
          >
            debug: {state}
          </div>
        )}
      </div>
    </div>
  );
}

export function isWorshipSurface(pathname?: string): boolean {
  if (typeof window === "undefined" && !pathname) return false;
  const p = (pathname || (typeof window !== "undefined" ? window.location.pathname : "")).toLowerCase();
  return (
    p.startsWith("/deen") ||
    p.includes("/prayer") ||
    p.includes("/qibla") ||
    p.includes("/quran") ||
    p.includes("match-day-prayer-scheduling")
  );
}

type BlockReason = "no-slot" | "blocked" | null;

/**
 * Only one network owns each existing ad placement at a time.
 * Ezoic connect-only mode renders NOTHING; the page's Ezoic header scripts can
 * still be detected by its onboarding scanner without requesting an auction.
 */
export function AdSlot(props: AdSlotProps) {
  const fromRoot = useContext(AdProviderContext);
  const provider = props.provider ?? (
    fromRoot.enabledProviders.includes("adsense") ? "adsense" :
    fromRoot.enabledProviders.includes("ezoic") ? "ezoic" : "off"
  );
  if (provider === "off" || provider === "infolinks" ||
      provider === "hilltopads" || provider === "monetag") return null;
  if (provider === "ezoic") {
    return (
      <EzoicPlacement
        {...props}
        ezoicPlaceholderId={props.ezoicPlaceholderId ?? fromRoot.ezoicPlaceholderId}
        ezoicApproved={props.ezoicApproved ?? fromRoot.ezoicApproved}
        ezoicServingEnabled={props.ezoicServingEnabled ?? fromRoot.ezoicServingEnabled}
      />
    );
  }
  return <AdSensePlacement {...props} />;
}

function EzoicPlacement({
  className, paddingX, ezoicPlaceholderId, ezoicApproved = false,
  ezoicServingEnabled = false,
}: AdSlotProps) {
  const router = useRouter({ warn: false });
  const suppressed = isNoindexSessionStoryMatch(router?.state?.matches ?? []);
  const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
  const id = typeof ezoicPlaceholderId === "number" ? ezoicPlaceholderId : null;
  const mayServe = !suppressed && !isAdForbiddenRoute(pathname) && ezoicMayServe({
    provider: "ezoic", ezoicPlaceholderId: id,
    ezoicApproved, ezoicServingEnabled,
  }, true, pathname);

  useEffect(() => {
    if (!mayServe || id === null || typeof window === "undefined") return;
    const w = window as typeof window & {
      ezstandalone?: { cmd?: Array<() => void>; showAds?: (id: number) => void };
    };
    const standalone = w.ezstandalone;
    if (!standalone) return;
    standalone.cmd = standalone.cmd || [];
    standalone.cmd.push(() => {
      // Ezoic's own consent manager must authorize the auction.
      // No impression/filled status is invented or reported here.
      standalone.showAds?.(id);
    });
    // Official Ezoic SPA API: remove the previous placeholder without a
    // browser refresh when its network toggle turns off.
    return () => {
      const current = (window as typeof window & {
        ezstandalone?: { cmd?: Array<() => void>;
          destroyPlaceholders?: (id: number) => void };
      }).ezstandalone;
      if (!current) return;
      current.cmd = current.cmd || [];
      current.cmd.push(() => current.destroyPlaceholders?.(id));
    };
  }, [mayServe, id]);

  if (!mayServe || id === null) return null;
  return (
    <div
      className={className}
      style={{ width: "100%", boxSizing: "border-box", padding: `20px ${paddingX ?? 24}px`, display: "flex", justifyContent: "center" }}
      data-ad-provider="ezoic"
      aria-label="Advertisement"
    >
      <div style={{ width: "100%", maxWidth: 480 }}>
        <div id={`ezoic-pub-ad-placeholder-${id}`} />
      </div>
    </div>
  );
}

function AdSensePlacement({ paddingX, className, slotId, allowPublicReviewArticle = false }: AdSlotProps) {
  // ADS_ENABLED=false (owner decision 2026-09-19): no ad slot renders anywhere
  // even if a mount site forgets to check the flag. Belt-and-braces with the
  // `adsEnabled() &&` guards at every mount site.
  if (!adsEnabled()) {
    return null;
  }
  // FR-013 / SC-007: Worship routes are never monetized.
  if (typeof window !== "undefined" && isWorshipSurface(window.location.pathname)) {
    return null;
  }

  const effectiveSlotId = isRealSlot(slotId) ? (slotId as string) : DEFAULT_AD_SLOT_ID;
  const hasRealSlot = isRealSlot(slotId);
  // No real slot (and no saved sponsor slot) means NO ad DOM at all — never
  // render a placeholder <ins> carrying REPLACE_WITH_REAL_SLOT_ID. A fake
  // slot id in the DOM invites misattribution in audits and can never serve.
  if (!hasRealSlot && typeof window !== "undefined") {
    return null;
  }
  const [ready, setReady] = useState(false);
  const [blockReason, setBlockReason] = useState<BlockReason>(hasRealSlot ? null : "no-slot");
  const [isNonPersonalized, setIsNonPersonalized] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const pushedRef = useRef(false);
  const insRef = useRef<HTMLModElement | null>(null);
  const debug = typeof window !== "undefined" && isDebugEnabled();
  // useRouter without a provider returns undefined (no throw), so tests and
  // non-router mounts keep working; the suppression then simply does not apply.
  const router = useRouter({ warn: false });
  const suppressed = isNoindexSessionStoryMatch(router?.state?.matches ?? []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (suppressed) return;
    if (isWorshipSurface(window.location.pathname)) {
      return;
    }
    if (!hasRealSlot) {
      debugLog("mount", { state: "no-slot" });
      setBlockReason("no-slot");
      return;
    }
    const consent = getAdsConsent();
    const blocked = !!(window as unknown as { __ilwirAdsBlocked?: boolean }).__ilwirAdsBlocked;
    debugLog("mount", { consent, blocked, path: window.location.pathname });

    if (blocked) {
      setBlockReason("blocked");
      return;
    }

    // FR-011 / SC-006: Where consent is absent or refused, serve non-personalized ads
    // rather than none, and never treat refusal as an error.
    const nonPersonalized = consent !== "granted";
    setIsNonPersonalized(nonPersonalized);
    setBlockReason(null);
    setReady(true);
  }, [hasRealSlot, suppressed]);

  useEffect(() => {
    if (!ready || pushedRef.current || suppressed) return;
    pushedRef.current = true;
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      if (isNonPersonalized) {
        (w.adsbygoogle as any).requestNonPersonalizedAds = 1;
      }
      w.adsbygoogle.push({});
      debugLog("push", { ok: true, nonPersonalized: isNonPersonalized });
    } catch (err) {
      debugLog("push", { ok: false, err: String(err) });
    }
  }, [ready, isNonPersonalized, suppressed]);

  // FR-014 / SC-008: Collapse cleanly if nothing fills
  useEffect(() => {
    const el = insRef.current;
    if (!el || typeof MutationObserver === "undefined") return;
    if (el.getAttribute("data-ad-status") === "unfilled") {
      setCollapsed(true);
      return;
    }
    const observer = new MutationObserver(() => {
      const status = el.getAttribute("data-ad-status");
      if (status === "unfilled") {
        setCollapsed(true);
      }
    });
    observer.observe(el, { attributes: true, attributeFilter: ["data-ad-status"] });
    return () => observer.disconnect();
  }, [ready]);

  // 023 — a noindex session story never renders an ad unit, not even in debug.
  if (suppressed) {
    return null;
  }

  // 021 FR-006/FR-041 — a non-staff visitor never sees an empty ad frame, and a
  // forbidden route (worship, private messaging, checkout, orders, library,
  // settings, admin) renders no slot at all. Staff keep the diagnostic card.
  const path = typeof window !== "undefined" ? window.location.pathname : "/";
  const articleOnly = allowPublicReviewArticle && isPublicReviewReaderPath(path);
  if (!debug && ((isAdForbiddenRoute(path) && !articleOnly) || blockReason === "no-slot" || collapsed || blockReason)) {
    return null;
  }

  // Pre-approval / no real slot configured: render NOTHING.
  if (blockReason === "no-slot" || collapsed) {
    return null;
  }

  // Real slot exists but ads blocked by adblocker → placeholder card stands in
  if (blockReason) {
    return (
      <PlaceholderCard
        paddingX={paddingX}
        className={className}
        state={blockReason}
        debug={debug}
      />
    );
  }

  if (!ready) return null;

  // Real ad render — serves personalized or non-personalized depending on consent
  const wrapperStyle: React.CSSProperties = {
    paddingLeft: paddingX,
    paddingRight: paddingX,
    paddingTop: 20,
    paddingBottom: 20,
    width: "100%",
    boxSizing: "border-box",
    display: "flex",
    justifyContent: "center",
    contain: "layout",
  };
  const cardStyle: React.CSSProperties = {
    width: "100%",
    maxWidth: 480,
    minHeight: 110,
    borderRadius: 20,
    boxSizing: "border-box",
    overflow: "hidden",
    background: "linear-gradient(135deg, #000 0%, #031a0a 50%, #000 100%)",
    border: "1px solid rgba(212, 175, 55, 0.28)",
    padding: 12,
  };
  return (
    <div
      className={className}
      style={wrapperStyle}
      data-adslot-state={isNonPersonalized ? "non-personalized" : "ready"}
    >
      <div style={cardStyle}>
        <p aria-label="Advertisements" style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.12em", color: "rgba(255,255,255,0.55)", marginBottom: 8 }}>
          Advertisements
        </p>
        <ins
          ref={insRef}
          className="adsbygoogle"
          style={{ display: "block", width: "100%" }}
          data-ad-client="ca-pub-8601180242474373"
          data-ad-slot={effectiveSlotId}
          data-ad-format="auto"
          data-full-width-responsive="true"
          {...(isNonPersonalized ? { "data-ad-non-personalized-ads": "1" } : {})}
        />
        {debug && (
          <div style={{ marginTop: 8, fontSize: "0.65rem", opacity: 0.5, color: "#fff" }}>
            debug: {isNonPersonalized ? "non-personalized" : "ready"}
          </div>
        )}
      </div>
    </div>
  );
}

export default AdSlot;
