/**
 * R248 reusable vertical publisher stack. /play owns the initial placement;
 * later eligible surfaces can reuse this component when the owner chooses.
 * Never fabricate ad creatives, fill or partner approval.
 */
import { AdSlot } from "./AdSlot";
import { HilltopAdsLiveBanner } from "./HilltopAdsSandboxPreview";
import { MonetagVignetteLive } from "./MonetagVignetteLive";
import { InfolinksLiveLoader } from "./InfolinksLiveLoader";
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
  // Ezoic and Infolinks serving flags/approval are their own administrator
  // switches. ADS_ENABLED controls legacy AdSense, not these network toggles.
  const infolinksActive = infolinksMayServe(settings, true, "/play");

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
      {/* Real Hilltop zone requested automatically when consent and toggle
          allow it; sandbox blocks its default popup and top navigation.
          No-fill units collapse instead of displaying a fake placeholder. */}
      <HilltopAdsLiveBanner
        enabled={enabled.includes("hilltopads")}
        paddingX={paddingX}
      />
      {/* Monetag's confirmed Vignette is an overlay, not a banner card.
          It loads automatically whenever the admin toggle and visitor consent
          allow it on /play. No extra QA click or push worker. */}
      <MonetagVignetteLive enabled={enabled.includes("monetag")} />
      <InfolinksLiveLoader active={infolinksActive} pid={settings.infolinksPid} />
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
