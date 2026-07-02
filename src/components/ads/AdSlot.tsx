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
export function AdSlot({ paddingX, className }: AdSlotProps) {
  const [ready, setReady] = useState(false);
  const pushedRef = useRef(false);
  const insRef = useRef<HTMLModElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (getAdsConsent() !== "granted") return;
    if ((window as unknown as { __ilwirAdsBlocked?: boolean }).__ilwirAdsBlocked) return;
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || pushedRef.current) return;
    pushedRef.current = true;
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
    } catch {
      /* AdSense push errors are non-fatal; silent per SDK guidance. */
    }
  }, [ready]);

  if (!ready) return null;

  return (
    <div
      className={className}
      style={{
        paddingLeft: paddingX,
        paddingRight: paddingX,
        paddingTop: 26,
        paddingBottom: 26,
      }}
    >
      <div
        style={{
          border: "1px solid rgba(255,255,255,0.08)",
          background: "rgba(255,255,255,0.03)",
          borderRadius: 16,
          padding: "18px 16px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: 120,
        }}
      >
        <div
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: "0.6rem",
            letterSpacing: "0.3em",
            textTransform: "uppercase",
            color: "rgba(212, 175, 55, 0.55)",
            marginBottom: 12,
          }}
        >
          Advertisement
        </div>
        <ins
          ref={insRef}
          className="adsbygoogle"
          style={{ display: "block", width: "100%" }}
          data-ad-client="ca-pub-8601180242474373"
          data-ad-slot="REPLACE_WITH_REAL_SLOT_ID"
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </div>
  );
}

export default AdSlot;
