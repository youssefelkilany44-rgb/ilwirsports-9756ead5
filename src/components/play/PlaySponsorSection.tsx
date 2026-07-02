/**
 * PlaySponsorSection — /play-specific sponsor wall.
 *
 * Reads sponsors filtered by `show_on_play_page` and ordered by
 * `play_page_order`, plus the `play_page_config` JSON map. Renders an
 * Adsterra native banner slot at `ad_position` when `ad_enabled` is true.
 *
 * Hardened: any malformed config falls back to safe defaults; missing
 * data hides the section silently without breaking /play.
 */
import { Component, useEffect, useRef, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { SponsorPlate } from "@/components/sponsors/SponsorDock";
import type { SponsorDTO } from "@/lib/sponsors.functions";

/**
 * SafePlate — swallows render errors from SponsorPlate (e.g. SmartImage missing
 * or an unexpected sponsor payload) so /play never blanks out on one bad tile.
 */
class SafePlate extends Component<{ children: ReactNode; name: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    // eslint-disable-next-line no-console
    console.warn("[PlaySponsorSection] tile render failed", this.props.name, err);
  }
  render() {
    if (this.state.failed) {
      return (
        <div
          aria-label={this.props.name}
          className="flex h-[112px] w-full items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 text-center text-[11px] uppercase tracking-[0.28em] text-pearl/60"
        >
          {this.props.name}
        </div>
      );
    }
    return this.props.children;
  }
}
import {
  listPlayPageSponsors,
  getPlayPageConfig,
  type PlayPageSponsor,
} from "@/lib/play-page.functions";
import {
  parsePlayPageConfig,
  computeAdInsertIndex,
  filterAndSortPlaySponsors,
} from "@/lib/play-page-helpers";

// Map /play's PlayPageSponsor shape into the SponsorDTO shape SponsorPlate expects.
// Structurally identical apart from the ordering field (play_page_order → sort_order).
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


function AdsterraSlot({ scriptId }: { scriptId: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !scriptId) return;
    // Avoid double-injection on re-render.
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
        minHeight: 90,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.06)",
        borderRadius: 16,
        padding: 12,
      }}
    >
      <div id={`container-${scriptId}`} />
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

  // Nothing to render and no ad → hide section.
  if (sponsors.length === 0 && !cfg.adEnabled) return null;

  // Build items, interleaving the Adsterra slot at position `adPosition`.
  type Item = { kind: "sponsor"; s: PlayPageSponsor } | { kind: "ad" };
  const items: Item[] = sponsors.map((s) => ({ kind: "sponsor", s } as Item));
  if (cfg.adEnabled && cfg.adScriptId) {
    items.splice(computeAdInsertIndex(items.length, cfg.adPosition), 0, { kind: "ad" });
  }

  const goldHair =
    "linear-gradient(90deg, transparent, color-mix(in oklab, var(--gold,#d4af37) 60%, transparent))";
  const goldHairRev =
    "linear-gradient(90deg, color-mix(in oklab, var(--gold,#d4af37) 60%, transparent), transparent)";

  return (
    <section
      data-testid="play-sponsor-section"
      aria-label="ILWIR partners"
      style={{ padding: "28px 24px 16px" }}
    >
      {/* Header — matches SponsorDock's "Trusted partners" + gold-hairline "Powered by" */}
      <p className="mb-1 text-center text-[9px] font-semibold uppercase tracking-[0.42em] text-mist/70">
        Trusted partners
      </p>
      <div className="mb-4 flex items-center justify-center gap-3">
        <span aria-hidden className="h-px w-8" style={{ background: goldHair }} />
        <p
          className="text-center text-[10px] font-semibold uppercase tracking-[0.42em]"
          style={{ color: "color-mix(in oklab, var(--gold,#d4af37) 80%, white 20%)" }}
        >
          Powered by
        </p>
        <span aria-hidden className="h-px w-8" style={{ background: goldHairRev }} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5 [&>*]:w-full">
        {items.map((it, i) =>
          it.kind === "ad" ? (
            <div key={`ad-${i}`} className="col-span-2 sm:col-span-3 lg:col-span-4">
              <AdsterraSlot scriptId={cfg.adScriptId!} />
            </div>
          ) : (
            <SafePlate key={it.s.id} name={it.s.name}>
              <SponsorPlate sponsor={toSponsorDTO(it.s)} size="md" />
            </SafePlate>
          ),
        )}
      </div>
    </section>
  );
}
