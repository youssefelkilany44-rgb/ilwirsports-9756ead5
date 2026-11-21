/**
 * R248 reusable vertical publisher stack. /play owns the initial placement;
 * later eligible surfaces can reuse this component when the owner chooses.
 * Never fabricate ad creatives, fill or partner approval.
 */
import { AdSlot } from "./AdSlot";
import { adsEnabled } from "@/lib/ads-config";
import {
  infolinksMayServe,
  type PublicAdProviderSettings,
} from "@/lib/ad-provider";

type Props = {
  placement: "play" | "article";
  settings: PublicAdProviderSettings;
  googleSlotId?: string;
  paddingX?: number;
};

export function AdNetworkStack({
  placement, settings, googleSlotId, paddingX = 24,
}: Props) {
  // Never place units on routes that have not been explicitly approved for ads.
  if (placement !== "play") return null;

  const enabled = settings.enabledProviders;
  if (enabled.length === 0) return null;
  const infolinksActive = infolinksMayServe(settings, adsEnabled(), "/play");

  return (
    <section
      data-testid="ad-network-stack"
      data-placement={placement}
      aria-label="Advertising"
      className="flex w-full flex-col items-center gap-3"
    >
      {/* Keep the original AdSense location and card width. */}
      {enabled.includes("adsense") ? (
        <AdSlot paddingX={paddingX} provider="adsense" slotId={googleSlotId} />
      ) : null}
      {enabled.includes("ezoic") ? (
        <AdSlot
          paddingX={paddingX}
          provider="ezoic"
          ezoicPlaceholderId={settings.ezoicPlaceholderId}
          ezoicApproved={settings.ezoicApproved}
          ezoicServingEnabled={settings.ezoicServingEnabled}
        />
      ) : null}
      {/* HilltopAds zone deliberately absent: site verification only.
          The uploaded verification file is not an ad unit or script.
          HilltopAds must supply a site-approved, non-pop-up banner zone
          before an actual creative can be safely mounted here. */}
      {/* Monetag remains verification-only until official approval and a
          family-friendly display zone are supplied. Never register the uploaded
          root-scope push / sw.js or inject its 3nbf4.com code here. */}
      {infolinksActive ? (
        <div
          data-ad-provider="infolinks"
          data-testid="infolinks-placement-anchor"
          aria-label="Infolinks advertising area"
          className="w-full"
          style={{ boxSizing: "border-box", maxWidth: 480, padding: `0 ${paddingX}px` }}
        >
          {/* Infolinks generic script is NOT a fixed-container banner API.
              No fake ad or reserved blank card is shown until its approved
              integration inserts a real format. */}
          <div id="ilwir-infolinks-play-anchor" />
        </div>
      ) : null}
    </section>
  );
}
