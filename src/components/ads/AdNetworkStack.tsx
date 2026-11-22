/**
 * Spec036 R258 — publisher toggles express owner selection, not approval/fill.
 * Do not expose fake ad cards or partner names to visitors. Rejected Monetag
 * and the unreviewed Hilltop MultiTag stay offline until provider evidence
 * supports a safe, real inventory format.
 */
import { AdSlot } from "./AdSlot";
import { MonetagVignetteLive } from "./MonetagVignetteLive";
import { MonetagInPagePushLive } from "./MonetagInPagePushLive";
import { InfolinksLiveLoader } from "./InfolinksLiveLoader";
import { adsEnabled, adsReviewMode } from "@/lib/ads-config";
import { infolinksMayServe, type PublicAdProviderSettings } from "@/lib/ad-provider";

type Props = {
  placement: "play" | "article";
  settings: PublicAdProviderSettings;
  googleSlotId?: string;
  paddingX?: number;
  /** Only an evidence-backed public matchday article can receive inventory. */
  allowLiveAds?: boolean;
};

export function AdNetworkStack({
  placement, settings, googleSlotId, paddingX = 24, allowLiveAds = false,
}: Props) {
  const onPlay = placement === "play";
  if (!onPlay && !allowLiveAds) return null;
  const enabled = settings.enabledProviders;
  const adsenseReady = enabled.includes("adsense") &&
    settings.adsenseAccountApproved === true &&
    settings.adsenseServingEnabled === true &&
    adsEnabled() && !adsReviewMode() && Boolean(googleSlotId);
  const ezoicReady = onPlay && enabled.includes("ezoic") &&
    settings.ezoicApproved && settings.ezoicServingEnabled &&
    settings.ezoicPlaceholderId !== null;
  const infolinksReady = onPlay && infolinksMayServe(settings, true, "/play");
  const monetagReady = onPlay && enabled.includes("monetag") &&
    settings.monetagAccountApproved === true;
  // Hilltop zone #7648581 currently serves an unreviewed download-looking
  // MultiTag creative. Sandbox popup blocking is not an endorsement of
  // its destination. No loader runs until a vetted replacement is provided.
  if (!adsenseReady && !ezoicReady && !infolinksReady && !monetagReady) return null;

  return (
    <section data-testid="ad-network-stack" data-placement={placement}
      aria-label="Sponsored links" className="mx-auto flex w-full max-w-[760px] flex-col items-center gap-3"
      style={{ paddingInline: paddingX }}>
      {adsenseReady && (
        <AdSlot paddingX={0} provider="adsense" slotId={googleSlotId}
          allowPublicReviewArticle={!onPlay} />
      )}
      {ezoicReady && (
        <AdSlot paddingX={0} provider="ezoic"
          ezoicPlaceholderId={settings.ezoicPlaceholderId}
          ezoicApproved={settings.ezoicApproved}
          ezoicServingEnabled={settings.ezoicServingEnabled} />
      )}
      {infolinksReady && (
        <InfolinksLiveLoader active pid={settings.infolinksPid} />
      )}
      {monetagReady && <MonetagVignetteLive enabled />}
      {monetagReady && <MonetagInPagePushLive enabled />}
    </section>
  );
}
