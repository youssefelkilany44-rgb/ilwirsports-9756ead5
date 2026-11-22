/**
 * R256 premium independent publisher frames on /play and approved public
 * editorial review reading surfaces. Frame != paid creative; vendor fill is
 * not simulated. No popup permissions are granted.
 */
import { useEffect, useState } from "react";
import { AdSlot } from "./AdSlot";
import { HilltopAdsLiveBanner } from "./HilltopAdsSandboxPreview";
import { MonetagVignetteLive } from "./MonetagVignetteLive";
import { InfolinksLiveLoader } from "./InfolinksLiveLoader";
import { PremiumPublisherFrame } from "./PremiumPublisherFrame";
import { getAdsConsent } from "./AdSenseLoader";
import { adsEnabled, adsReviewMode } from "@/lib/ads-config";
import { infolinksMayServe, type PublicAdProviderSettings } from "@/lib/ad-provider";

type Props = {
  placement: "play" | "article";
  settings: PublicAdProviderSettings;
  googleSlotId?: string;
  paddingX?: number;
};

export function AdNetworkStack({ placement, settings, googleSlotId, paddingX = 24 }: Props) {
  const enabled = settings.enabledProviders;
  const onPlay = placement === "play";
  const [consented, setConsented] = useState(false);
  useEffect(() => {
    const sync = () => setConsented(getAdsConsent() === "granted");
    sync();
    window.addEventListener("ilwir:ads-consent", sync);
    return () => window.removeEventListener("ilwir:ads-consent", sync);
  }, []);

  if (!enabled.length) return null;
  const infolinksActive = onPlay && infolinksMayServe(settings, true, "/play");
  const adsenseReady = onPlay && adsEnabled() && !adsReviewMode() && Boolean(googleSlotId);
  const ezoicReady = onPlay && settings.ezoicApproved &&
    settings.ezoicServingEnabled && settings.ezoicPlaceholderId !== null;
  return (
    <section data-testid="ad-network-stack" data-placement={placement}
      aria-label="Advertising placements"
      className="mx-auto flex w-full max-w-[760px] flex-col gap-4 py-3"
      style={{ paddingInline: paddingX }}>
      {enabled.includes("adsense") && (
        <PremiumPublisherFrame provider="adsense" title="Google AdSense">
          {adsenseReady
            ? <AdSlot paddingX={0} provider="adsense" slotId={googleSlotId} />
            : <p className="py-3 text-center text-xs text-white/55">Display inventory awaiting Google approval</p>}
        </PremiumPublisherFrame>
      )}
      {enabled.includes("ezoic") && (
        <PremiumPublisherFrame provider="ezoic" title="Ezoic">
          {ezoicReady
            ? <AdSlot paddingX={0} provider="ezoic"
                ezoicPlaceholderId={settings.ezoicPlaceholderId}
                ezoicApproved={settings.ezoicApproved}
                ezoicServingEnabled={settings.ezoicServingEnabled} />
            : <p className="py-3 text-center text-xs text-white/55">Awaiting an approved Ezoic display placement</p>}
        </PremiumPublisherFrame>
      )}
      {enabled.includes("hilltopads") && (
        <PremiumPublisherFrame provider="hilltopads" title="HilltopAds">
          <HilltopAdsLiveBanner enabled={consented} paddingX={0} />
          <p className="px-3 py-2 text-center text-[11px] leading-5 text-white/50">
            {consented ? "Banner request enabled; creative appears when supplied" : "Requires prior visitor advertising permission"}
          </p>
        </PremiumPublisherFrame>
      )}
      {enabled.includes("monetag") && (
        <PremiumPublisherFrame provider="monetag" title="Monetag Vignette">
          {onPlay ? <MonetagVignetteLive enabled /> : null}
          <p className="px-3 py-3 text-center text-xs leading-5 text-white/55">
            {onPlay && consented
              ? "Vignette connected; overlay display depends on Monetag inventory"
              : "Vignette is an overlay, not a rectangular banner"}
          </p>
        </PremiumPublisherFrame>
      )}
      {enabled.includes("infolinks") && (
        <PremiumPublisherFrame provider="infolinks" title="Infolinks">
          {onPlay ? <InfolinksLiveLoader active={infolinksActive} pid={settings.infolinksPid} /> : null}
          {infolinksActive
            ? <div data-ad-provider="infolinks" data-testid="infolinks-placement-anchor" className="w-full">
                <div id="ilwir-infolinks-play-anchor" />
                <p className="py-3 text-center text-xs text-white/55">Automatic ad formats enabled; fill is publisher-controlled</p>
              </div>
            : <p className="py-3 text-center text-xs text-white/55">Awaiting Infolinks serving approval</p>}
        </PremiumPublisherFrame>
      )}
    </section>
  );
}
