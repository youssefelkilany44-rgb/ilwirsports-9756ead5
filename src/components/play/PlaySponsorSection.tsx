/**
 * PlaySponsorSection — /play sponsor wall and R248 multi-network banner stack:
 *   1) Sponsor showcase via PartnerWall ("Powered by")
 *   2) One independent stacked area per enabled network, with no fake fills
 *
 * Reads sponsors filtered by `show_on_play_page` / `play_page_order` and the
 * `play_page_config` JSON map. Malformed config falls back to safe defaults;
 * missing sponsors hide the sponsor block silently without breaking /play.
 */
import { Component, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PartnerWall } from "@/components/sponsors/SponsorDock";
import type { SponsorDTO } from "@/lib/sponsors.functions";
import { AdNetworkStack } from "@/components/ads/AdNetworkStack";
import { ConsentBanner } from "@/components/ads/ConsentBanner";
import { resolvePublicAdSettings } from "@/lib/ad-provider";
import { Shimmer } from "@/components/ui/Shimmer";

import {
  listPlayPageSponsors,
  getPlayPageConfig,
  type PlayPageSponsor,
} from "@/lib/play-page.functions";
import { filterAndSortPlaySponsors } from "@/lib/play-page-helpers";

/** Swallow render errors from a sponsor block so /play never blanks out. */
class SafeBlock extends Component<{ children: ReactNode; name: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn("[PlaySponsorSection] block render failed", this.props.name, err);
  }
  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

function toSponsorDTO(s: PlayPageSponsor): SponsorDTO {
  return {
    id: s.id,
    name: s.name,
    tagline: s.tagline,
    description: s.description,
    logo_url: s.logo_url,
    website: s.website,
    tier: s.tier,
    glow_color: s.glow_color,
    sort_order: s.play_page_order,
  };
}

/** Skeleton matching the AdSlot premium card footprint. */
function AdBlockSkeleton() {
  return (
    <div
      style={{
        padding: "20px 24px",
        width: "100%",
        boxSizing: "border-box",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div
        aria-hidden
        className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02]"
        style={{ width: "100%", maxWidth: 480, height: 120 }}
      >
        <Shimmer tint={16} />
      </div>
    </div>
  );
}

/** Skeleton grid matching the PartnerWall tile footprint (2/3/4 cols). */
function PartnerWallSkeleton() {
  return (
    <section aria-hidden style={{ padding: "28px 24px 8px" }}>
      <div className="mb-4 h-3 w-32 mx-auto rounded bg-white/[0.04] relative overflow-hidden">
        <Shimmer tint={12} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02]"
            style={{ height: 112 }}
          >
            <Shimmer tint={14} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function PlaySponsorSection() {
  const fetchSponsors = useServerFn(listPlayPageSponsors);
  const fetchConfig = useServerFn(getPlayPageConfig);

  const sponsorsQ = useQuery({
    queryKey: ["play-page-sponsors"],
    queryFn: async () => {
      try {
        return await fetchSponsors();
      } catch {
        return [] as PlayPageSponsor[];
      }
    },
    staleTime: 60_000,
    retry: 1,
  });

  const configQ = useQuery({
    queryKey: ["play-page-config"],
    queryFn: async () => {
      try {
        return await fetchConfig();
      } catch {
        return {} as Record<string, unknown>;
      }
    },
    staleTime: 15_000,
    refetchInterval: 45_000,
    retry: 1,
  });

  const sponsors = filterAndSortPlaySponsors(Array.isArray(sponsorsQ.data) ? sponsorsQ.data : []);
  // Publisher controls are independent of retired legacy flags.
  const selectedAdNetwork = resolvePublicAdSettings(configQ.data ?? undefined);

  const rawConfig = (configQ.data ?? {}) as Record<string, unknown>;
  const googleAdEnabled = rawConfig.google_ad_enabled === true;
  const googleAdSlotIdRaw =
    typeof rawConfig.google_ad_slot_id === "string" ? (rawConfig.google_ad_slot_id as string) : "";
  const googleAdSlotIdTrim = googleAdSlotIdRaw.trim();
  const googleAdIsReal =
    /^\d{9,11}$/.test(googleAdSlotIdTrim) &&
    !googleAdSlotIdTrim.startsWith("REPLACE_") &&
    !/^(your|slot|xxx+)/i.test(googleAdSlotIdTrim);
  const googleAdSlot = googleAdEnabled && googleAdIsReal ? googleAdSlotIdTrim : undefined;

  const dtoSponsors = sponsors.map(toSponsorDTO);
  const sponsorsLoading = sponsorsQ.isLoading;
  const configLoading = configQ.isLoading;

  return (
    <>
      {/* One prior browser permission choice, not a test button for each network.
          In-session settings changes and 45-second polling alter the real ads
          without reloading /play. Consent remains independently revocable. */}
      <ConsentBanner enabled={!configLoading && selectedAdNetwork.enabledProviders.some(
        (name) => name === "monetag" || name === "hilltopads" ||
          (name === "infolinks" && selectedAdNetwork.infolinksApproved &&
           selectedAdNetwork.infolinksServingEnabled),
      )} />
      {/* BLOCK 1 — Sponsor showcase ("Powered by") via PartnerWall */}
      {sponsorsLoading ? (
        <PartnerWallSkeleton />
      ) : dtoSponsors.length > 0 ? (
        <SafeBlock name="sponsors">
          <section
            data-testid="play-sponsor-section"
            aria-label="ILWIR partners"
            style={{ padding: "28px 24px 8px" }}
          >
            <PartnerWall sponsors={dtoSponsors} label="Powered by" />
          </section>
        </SafeBlock>
      ) : null}

      {/* BLOCK 2 — Google AdSense (always mounted; premium placeholder if disabled/invalid) */}
      {configLoading ? (
        <AdBlockSkeleton />
      ) : (
        <SafeBlock name="adsense">
          <AdNetworkStack
            placement="play"
            paddingX={24}
            settings={selectedAdNetwork}
            googleSlotId={googleAdSlot}
          />
        </SafeBlock>
      )}

    </>
  );
}
