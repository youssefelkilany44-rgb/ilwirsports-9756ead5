/**
 * SponsorDock — premium "Powered by" surface for ILWIR.
 *
 * Goals:
 *  - Renders sponsor logos correctly everywhere (lazy, cached, aspect-preserving).
 *  - Dark glassmorphism + thin metallic gold edge + per-sponsor emerald/branded glow.
 *  - Three density variants for the four tab placements:
 *      full     → Home tab (logos + tagline + shimmer sweep)
 *      compact  → Sessions tab (logos in a tighter row)
 *      minimal  → Chats / Profile tabs (single line, smallest footprint)
 *  - Non-intrusive: only renders when there is at least one visible sponsor.
 *  - Memoized + uses SmartImage so it stays smooth during scroll.
 */
import { memo, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, useReducedMotion } from "framer-motion";
import { SmartImage } from "@/components/SmartImage";
import { listVisibleSponsors, type SponsorDTO } from "@/lib/sponsors.functions";
import { useIsScrolling } from "@/hooks/use-is-scrolling";
import { cn } from "@/lib/utils";

type Variant = "full" | "compact" | "minimal";

export interface SponsorDockProps {
  variant?: Variant;
  className?: string;
  /** Optional label, defaults to "Powered by" / "Supported by". */
  label?: string;
}

function SponsorDockInner({ variant = "full", className, label }: SponsorDockProps) {
  const fetchSponsors = useServerFn(listVisibleSponsors);
  const { data: sponsors } = useQuery({
    queryKey: ["sponsors-visible"],
    queryFn: () => fetchSponsors(),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  });

  if (!sponsors || sponsors.length === 0) return null;

  if (variant === "minimal") {
    return <MinimalRow sponsors={sponsors} className={className} label={label ?? "Supported by"} />;
  }
  if (variant === "compact") {
    return <CompactDock sponsors={sponsors} className={className} label={label ?? "Powered by"} />;
  }
  return <FullDock sponsors={sponsors} className={className} label={label ?? "Powered by"} />;
}

export const SponsorDock = memo(SponsorDockInner);

/* ─────────────────────────── Variants ─────────────────────────── */

function FullDock({
  sponsors,
  className,
  label,
}: {
  sponsors: SponsorDTO[];
  className?: string;
  label: string;
}) {
  const reduced = useReducedMotion();
  const scrolling = useIsScrolling();
  const animate = !reduced && !scrolling;

  // Rotating spotlight every ~6s for multi-sponsor presence.
  const [spot, setSpot] = useState(0);
  useEffect(() => {
    if (sponsors.length <= 1) return;
    const id = window.setInterval(() => setSpot((i) => (i + 1) % sponsors.length), 6000);
    return () => window.clearInterval(id);
  }, [sponsors.length]);

  const featured = sponsors[spot] ?? sponsors[0];

  return (
    <section
      aria-label="ILWIR partners"
      className={cn(
        "relative mx-5 mb-2 mt-8 overflow-hidden rounded-[22px]",
        "border border-white/[0.06]",
        "bg-[linear-gradient(180deg,rgba(8,12,11,0.78)_0%,rgba(4,8,8,0.82)_100%)]",
        "shadow-[0_30px_60px_-30px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.04)]",
        "backdrop-blur-md",
        className,
      )}
      style={{ contentVisibility: "auto", containIntrinsicSize: "180px" }}
    >
      {/* Metallic gold top edge */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-6 top-0 h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, color-mix(in oklab, var(--gold, #d4af37) 60%, transparent) 50%, transparent 100%)",
        }}
      />
      {/* Per-sponsor branded halo */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -inset-12 opacity-60"
        animate={animate ? { opacity: [0.45, 0.7, 0.45] } : undefined}
        transition={animate ? { duration: 6, repeat: Infinity, ease: "easeInOut" } : undefined}
        style={{
          background: `radial-gradient(45% 55% at 50% 0%, ${haloColor(featured?.glow_color)} 0%, transparent 70%)`,
        }}
      />
      {/* Shimmer sweep */}
      {animate && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-1/3"
          initial={{ x: "-120%" }}
          animate={{ x: "260%" }}
          transition={{ duration: 7, repeat: Infinity, ease: "easeInOut", repeatDelay: 3 }}
          style={{
            background:
              "linear-gradient(110deg, transparent 0%, rgba(255,255,255,0.04) 45%, rgba(255,255,255,0.10) 50%, rgba(255,255,255,0.04) 55%, transparent 100%)",
          }}
        />
      )}

      <div className="relative px-5 py-4">
        <div className="mb-3 flex items-center justify-between">
          <p
            className="text-[10px] font-semibold uppercase tracking-[0.32em]"
            style={{ color: "color-mix(in oklab, var(--gold, #d4af37) 75%, white 25%)" }}
          >
            {label}
          </p>
          {sponsors.length > 1 && (
            <div className="flex items-center gap-1">
              {sponsors.slice(0, Math.min(sponsors.length, 6)).map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1 rounded-full transition-all duration-500",
                    i === spot
                      ? "w-4 bg-emerald-300/80"
                      : "w-1 bg-white/15",
                  )}
                />
              ))}
            </div>
          )}
        </div>

        <div
          className={cn(
            "flex gap-3 overflow-x-auto",
            "snap-x snap-mandatory scroll-px-1",
            "[&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]",
          )}
        >
          {sponsors.map((s) => (
            <SponsorTile key={s.id} sponsor={s} size="lg" />
          ))}
        </div>
      </div>
    </section>
  );
}

function CompactDock({
  sponsors,
  className,
  label,
}: {
  sponsors: SponsorDTO[];
  className?: string;
  label: string;
}) {
  return (
    <section
      aria-label="ILWIR partners"
      className={cn(
        "relative mx-5 my-6 overflow-hidden rounded-2xl",
        "border border-white/[0.05] bg-black/45 backdrop-blur-md",
        "shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]",
        className,
      )}
      style={{ contentVisibility: "auto", containIntrinsicSize: "96px" }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-6 top-0 h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent, color-mix(in oklab, var(--gold,#d4af37) 55%, transparent), transparent)",
        }}
      />
      <div className="flex items-center gap-3 px-4 py-3">
        <p
          className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.3em]"
          style={{ color: "color-mix(in oklab, var(--gold,#d4af37) 70%, white 30%)" }}
        >
          {label}
        </p>
        <div
          className={cn(
            "flex flex-1 items-center gap-2 overflow-x-auto",
            "[&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]",
          )}
        >
          {sponsors.map((s) => (
            <SponsorTile key={s.id} sponsor={s} size="sm" />
          ))}
        </div>
      </div>
    </section>
  );
}

function MinimalRow({
  sponsors,
  className,
  label,
}: {
  sponsors: SponsorDTO[];
  className?: string;
  label: string;
}) {
  return (
    <div
      aria-label="ILWIR partners"
      className={cn(
        "mx-5 my-5 flex items-center justify-center gap-3 rounded-xl border border-white/[0.04] bg-black/30 px-3 py-2 backdrop-blur-sm",
        className,
      )}
      style={{ contentVisibility: "auto", containIntrinsicSize: "44px" }}
    >
      <span
        className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.3em]"
        style={{ color: "color-mix(in oklab, var(--gold,#d4af37) 65%, white 35%)" }}
      >
        {label}
      </span>
      <div
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 overflow-x-auto",
          "[&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]",
        )}
      >
        {sponsors.map((s) => (
          <SponsorTile key={s.id} sponsor={s} size="xs" />
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────── Logo tile ─────────────────────────── */

type TileSize = "xs" | "sm" | "lg";

const tileDims: Record<TileSize, { h: string; w: string; logoH: number }> = {
  xs: { h: "h-7", w: "min-w-[64px]", logoH: 22 },
  sm: { h: "h-10", w: "min-w-[88px]", logoH: 32 },
  lg: { h: "h-16", w: "min-w-[120px]", logoH: 52 },
};

function SponsorTile({ sponsor, size }: { sponsor: SponsorDTO; size: TileSize }) {
  const dims = tileDims[size];
  const glow = haloColor(sponsor.glow_color);

  const inner = (
    <div
      className={cn(
        "group relative flex shrink-0 snap-start items-center justify-center gap-2 rounded-xl px-3",
        dims.h,
        dims.w,
        "border border-white/[0.05] bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(255,255,255,0.01))]",
        "transition-all duration-500 hover:border-white/15",
      )}
      style={{
        boxShadow: `0 6px 18px -10px ${glow}, inset 0 1px 0 rgba(255,255,255,0.04)`,
      }}
    >
      {/* Soft brand halo behind the logo */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-xl opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{
          background: `radial-gradient(60% 80% at 50% 50%, ${glow} 0%, transparent 70%)`,
        }}
      />
      {sponsor.logo_url ? (
        <SmartImage
          src={sponsor.logo_url}
          alt={sponsor.name}
          height={dims.logoH}
          loading="lazy"
          surface="sponsor-dock"
          className={cn(
            "relative max-h-full w-auto object-contain",
            // Subtle brightness lift on dark — preserves transparent PNGs / SVGs.
            "drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]",
          )}
          style={{
            backgroundColor: "transparent",
            maxHeight: dims.logoH,
            // Make pure-black logos visible on dark backgrounds without
            // tinting colored logos: only mild contrast boost.
            filter: "brightness(1.05) contrast(1.02)",
          }}
        />
      ) : (
        <span className="font-display text-[11px] font-bold uppercase tracking-[0.22em] text-pearl/80">
          {sponsor.name}
        </span>
      )}
      {size === "lg" && sponsor.tagline && (
        <span className="sr-only">{sponsor.tagline}</span>
      )}
    </div>
  );

  const labelled = size === "lg" ? (
    <div className="flex shrink-0 snap-start flex-col items-center gap-1">
      {inner}
      {sponsor.tagline ? (
        <span className="line-clamp-1 max-w-[140px] text-center text-[10px] uppercase tracking-[0.18em] text-pearl/55">
          {sponsor.tagline}
        </span>
      ) : (
        <span className="text-center text-[9px] uppercase tracking-[0.22em] text-pearl/40">
          {sponsor.name}
        </span>
      )}
    </div>
  ) : (
    inner
  );

  if (sponsor.website) {
    return (
      <a
        href={sponsor.website}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={`Visit ${sponsor.name}${sponsor.tagline ? ` — ${sponsor.tagline}` : ""}`}
        className="shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/60 rounded-xl"
      >
        {labelled}
      </a>
    );
  }
  return labelled;
}

/* ─────────────────────────── Helpers ─────────────────────────── */

function haloColor(hex: string | null): string {
  if (hex && /^#([0-9a-fA-F]{6})$/.test(hex)) {
    // 30% alpha for a soft brand glow.
    return `${hex}4D`;
  }
  // Default emerald aura — matches ILWIR identity.
  return "rgba(16, 185, 129, 0.28)";
}
