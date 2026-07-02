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
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading");

  useEffect(() => {
    const el = ref.current;
    if (!el || !scriptId) return;
    if (el.dataset.injected === "1") return;

    const src = `//pl${scriptId}.profitableratecpm.com/${scriptId}/invoke.js`;
    // eslint-disable-next-line no-console
    console.info("[adsterra] injecting", { scriptId, src });

    // Timeout guard — if the vendor script never fires load/error (blocked by an
    // ad-blocker, DNS failure, network stall), surface that to console so the
    // host can diagnose why the tile stays empty.
    const timeout = window.setTimeout(() => {
      if (loadState === "loading") {
        // eslint-disable-next-line no-console
        console.warn("[adsterra] script did not load within 8s", { scriptId, src });
      }
    }, 8000);

    try {
      const s = document.createElement("script");
      s.async = true;
      s.setAttribute("data-cfasync", "false");
      s.src = src;
      s.onload = () => {
        // eslint-disable-next-line no-console
        console.info("[adsterra] script loaded", { scriptId });
        setLoadState("loaded");
        // Verify the vendor actually populated the container in a few frames.
        window.setTimeout(() => {
          const container = document.getElementById(`container-${scriptId}`);
          if (container && container.childElementCount === 0) {
            // eslint-disable-next-line no-console
            console.warn("[adsterra] script loaded but container is empty — vendor may have no fill", { scriptId });
          }
        }, 2500);
      };
      s.onerror = (ev) => {
        // eslint-disable-next-line no-console
        console.warn("[adsterra] script failed to load", { scriptId, src, event: String(ev) });
        setLoadState("error");
      };
      el.appendChild(s);
      el.dataset.injected = "1";
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn("[adsterra] inject threw", err);
      setLoadState("error");
    }

    return () => window.clearTimeout(timeout);
    // scriptId is stable per mount; loadState intentionally omitted to avoid re-inject.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptId]);

  return (
    <div
      data-testid="play-adsterra-slot"
      data-adsterra-state={loadState}
      ref={ref}
      style={{
        position: "relative",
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
        overflow: "hidden",
      }}
    >
      <div id={`container-${scriptId}`} style={{ width: "100%" }} />
      {loadState === "loading" && <Shimmer tint={14} />}
    </div>
  );
}

/** Skeleton block matching the AdSlot/Adsterra premium card footprint. */
function AdBlockSkeleton({ paddingX = 24 }: { paddingX?: number }) {
  return (
    <div
      aria-hidden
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
      <div
        style={{
          position: "relative",
          width: "100%",
          maxWidth: 480,
          height: 120,
          borderRadius: 20,
          overflow: "hidden",
          background: "linear-gradient(135deg, #000 0%, #031a0a 50%, #000 100%)",
          border: "1px solid rgba(212, 175, 55, 0.18)",
        }}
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
  const sponsorsLoading = sponsorsQ.isLoading;
  const configLoading = configQ.isLoading;

  return (
    <>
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
          <AdSlot paddingX={24} slotId={googleAdSlot} />
        </SafeBlock>
      )}

      {/* BLOCK 3 — Adsterra Native Banner (always mounted; placeholder if disabled/invalid) */}
      {configLoading ? (
        <AdBlockSkeleton />
      ) : (
        <SafeBlock name="adsterra">
          <AdsterraBlock enabled={cfg.adEnabled} scriptId={cfg.adScriptId} paddingX={24} />
        </SafeBlock>
      )}
    </>
  );
}

