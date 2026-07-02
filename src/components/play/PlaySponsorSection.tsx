/**
 * PlaySponsorSection — /play-specific triple stack:
 *   1) Sponsor showcase via PartnerWall ("Powered by")
 *   2) Google AdSense slot (AdSlot)
 *   3) Adsterra Native Banner (or shared premium placeholder)
 *
 * Reads sponsors filtered by `show_on_play_page` / `play_page_order` and the
 * `play_page_config` JSON map. Any malformed config falls back to safe
 * defaults; missing sponsors hide the sponsor block silently without breaking
 * /play.
 */
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PartnerWall } from "@/components/sponsors/SponsorDock";
import type { SponsorDTO } from "@/lib/sponsors.functions";
import { AdSlot } from "@/components/ads/AdSlot";
import { Shimmer } from "@/components/ui/Shimmer";

import {
  listPlayPageSponsors,
  getPlayPageConfig,
  type PlayPageSponsor,
} from "@/lib/play-page.functions";
import {
  parsePlayPageConfig,
  filterAndSortPlaySponsors,
} from "@/lib/play-page-helpers";

/** Swallow render errors from the sponsor block so /play never blanks out. */
class SafeBlock extends Component<{ children: ReactNode; name: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    // eslint-disable-next-line no-console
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

/** Adsterra native banner — injects the vendor script inside a bordered card. */
function AdsterraSlot({ scriptId }: { scriptId: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !scriptId) return;
    if (el.dataset.injected === "1") return;
    try {
      const s = document.createElement("script");
      s.async = true;
      s.setAttribute("data-cfasync", "false");
      s.src = `//pl${scriptId}.profitableratecpm.com/${scriptId}/invoke.js`;
      el.appendChild(s);
      el.dataset.injected = "1";
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn("[adsterra] inject failed", err);
    }
  }, [scriptId]);
  return (
    <div
      data-testid="play-adsterra-slot"
      ref={ref}
      style={{
        minHeight: 110,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "linear-gradient(135deg, #000 0%, #031a0a 50%, #000 100%)",
        border: "1px solid rgba(212, 175, 55, 0.28)",
        borderRadius: 20,
        padding: 12,
        width: "100%",
        maxWidth: 480,
        boxSizing: "border-box",
      }}
    >
      <div id={`container-${scriptId}`} />
    </div>
  );
}

/**
 * AdsterraBlock — standalone premium block.
 * When enabled + a valid script ID is saved, renders the real Adsterra unit
 * wrapped in the same premium bordered card. Otherwise renders the shared
 * AdSlot premium placeholder so the /play page never shows a broken box.
 */
export function AdsterraBlock({
  enabled,
  scriptId,
  paddingX = 24,
}: {
  enabled: boolean;
  scriptId: string | null;
  paddingX?: number;
}) {
  const trimmed = (scriptId ?? "").trim();
  const valid = enabled && !!trimmed && /^[A-Za-z0-9_-]{4,}$/.test(trimmed);
  if (!valid) {
    // Reuse the shared premium placeholder from AdSlot (no slotId → placeholder card).
    return <AdSlot paddingX={paddingX} />;
  }
  return (
    <div
      style={{
        paddingLeft: paddingX,
        paddingRight: paddingX,
        paddingTop: 20,
        paddingBottom: 20,
        width: "100%",
        boxSizing: "border-box",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <AdsterraSlot scriptId={trimmed} />
    </div>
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
        return {} as Record<string, any>;
      }
    },
    staleTime: 60_000,
    retry: 1,
  });

  const sponsors = filterAndSortPlaySponsors(
    Array.isArray(sponsorsQ.data) ? sponsorsQ.data : [],
  );
  const cfg = parsePlayPageConfig(configQ.data ?? undefined);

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

  return (
    <>
      {/* BLOCK 1 — Sponsor showcase ("Powered by") via PartnerWall */}
      {dtoSponsors.length > 0 && (
        <SafeBlock name="sponsors">
          <section
            data-testid="play-sponsor-section"
            aria-label="ILWIR partners"
            style={{ padding: "28px 24px 8px" }}
          >
            <PartnerWall sponsors={dtoSponsors} label="Powered by" />
          </section>
        </SafeBlock>
      )}

      {/* BLOCK 2 — Google AdSense (always mounted; premium placeholder if disabled/invalid) */}
      <SafeBlock name="adsense">
        <AdSlot paddingX={24} slotId={googleAdSlot} />
      </SafeBlock>

      {/* BLOCK 3 — Adsterra Native Banner (always mounted; placeholder if disabled/invalid) */}
      <SafeBlock name="adsterra">
        <AdsterraBlock enabled={cfg.adEnabled} scriptId={cfg.adScriptId} paddingX={24} />
      </SafeBlock>
    </>
  );
}
