import { useEffect, useRef, useState } from "react";
import { getAdsConsent } from "./AdSenseLoader";

type AdSlotProps = {
  /** Horizontal padding override (e.g. 24 to match a page's section padding). */
  paddingX?: number;
  className?: string;
};

/**
 * Real Google AdSense display ad unit, gated on consent + blocked-flag.
 * Renders a premium styled card matching PlaySponsorSection so the layout
 * doesn't jump and an unfilled/blocked ad reads as intentional whitespace.
 *
 * NOTE: `data-ad-slot` is the placeholder "REPLACE_WITH_REAL_SLOT_ID".
 * The real numeric slot ID must be generated in the AdSense dashboard
 * (Ads → By ad unit → Display ads) AFTER the account is approved.
 */
type BlockReason = "consent" | "blocked" | null;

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
  // eslint-disable-next-line no-console
  console.log(`[AdSlot:${where}]`, payload);
}

export function AdSlot({ paddingX, className }: AdSlotProps) {
  const [ready, setReady] = useState(false);
  const [blockReason, setBlockReason] = useState<BlockReason>(null);
  const pushedRef = useRef(false);
  const insRef = useRef<HTMLModElement | null>(null);
  const debug = typeof window !== "undefined" && isDebugEnabled();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const consent = getAdsConsent();
    const blocked = !!(window as unknown as { __ilwirAdsBlocked?: boolean }).__ilwirAdsBlocked;
    debugLog("mount", { consent, blocked, path: window.location.pathname });
    if (consent !== "granted") {
      setBlockReason("consent");
      return;
    }
    if (blocked) {
      setBlockReason("blocked");
      return;
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || pushedRef.current) return;
    pushedRef.current = true;
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
      debugLog("push", { ok: true });
    } catch (err) {
      debugLog("push", { ok: false, err: String(err) });
      /* AdSense push errors are non-fatal; silent per SDK guidance. */
    }
  }, [ready]);

  const wrapperStyle: React.CSSProperties = {
    paddingLeft: paddingX,
    paddingRight: paddingX,
    paddingTop: 26,
    paddingBottom: 26,
  };
  const cardStyle: React.CSSProperties = {
    border: "1px solid rgba(255,255,255,0.08)",
    background: "rgba(255,255,255,0.03)",
    borderRadius: 16,
    padding: "18px 16px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 120,
  };
  const labelStyle: React.CSSProperties = {
    fontFamily: '"Space Grotesk", sans-serif',
    fontSize: "0.6rem",
    letterSpacing: "0.3em",
    textTransform: "uppercase",
    color: "rgba(212, 175, 55, 0.55)",
    marginBottom: 12,
  };

  // Graceful fallback: consent not granted OR ads blocked → keep the card
  // visible with a soft ILWIR house message so layout doesn't collapse.
  if (blockReason) {
    return (
      <div className={className} style={wrapperStyle} data-adslot-state={blockReason}>
        <div style={cardStyle}>
          <div style={labelStyle}>ILWIR</div>
          <div
            style={{
              fontFamily: '"Space Grotesk", sans-serif',
              fontSize: "0.85rem",
              color: "rgba(255,255,255,0.7)",
              textAlign: "center",
              lineHeight: 1.5,
            }}
          >
            {blockReason === "consent"
              ? "Ads are hidden until you accept cookies. Your experience stays clean either way."
              : "Ad blocker detected — no ads shown. Support ILWIR by allowing ads on this site."}
          </div>
          {debug && (
            <div style={{ marginTop: 8, fontSize: "0.65rem", opacity: 0.5 }}>
              debug: {blockReason}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!ready) return null;

  return (
    <div className={className} style={wrapperStyle} data-adslot-state="ready">
      <div style={cardStyle}>
        <div style={labelStyle}>Advertisement</div>
        <ins
          ref={insRef}
          className="adsbygoogle"
          style={{ display: "block", width: "100%" }}
          data-ad-client="ca-pub-8601180242474373"
          data-ad-slot="REPLACE_WITH_REAL_SLOT_ID"
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
        {debug && (
          <div style={{ marginTop: 8, fontSize: "0.65rem", opacity: 0.5 }}>
            debug: ready · path {typeof window !== "undefined" ? window.location.pathname : ""}
          </div>
        )}
      </div>
    </div>
  );
}

export default AdSlot;
