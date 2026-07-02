/**
 * SponsorDock — premium "Powered by" partner wall for ILWIR.
 *
 * Behavior:
 *  - 1 sponsor  → fully centered, large logo, luxury presentation.
 *  - 2+ sponsors → slow vertical marquee (bottom → top), infinite loop.
 *  - Glassmorphism card, metallic gold frame, emerald edge glow,
 *    cinematic light sweep, ambient floating particles.
 *  - Logos auto-fit (object-contain), preserve transparency, with an
 *    initials fallback when an image is missing/broken.
 *  - Memoized + SmartImage for caching; animations pause while scrolling.
 *
 * Placements: Home, Profile, Store (bottom, above bottom nav).
 */
import { memo, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { SmartImage } from "@/components/SmartImage";
import { listVisibleSponsors, type SponsorDTO } from "@/lib/sponsors.functions";
import { useIsScrolling } from "@/hooks/use-is-scrolling";
import { cn } from "@/lib/utils";

export interface SponsorDockProps {
  className?: string;
  /** Optional label, defaults to "Powered by". */
  label?: string;
  /**
   * @deprecated kept for backwards-compatibility with existing call-sites.
   * The component now picks its own layout based on sponsor count.
   */
  variant?: "full" | "compact" | "minimal" | "premium";
}

function SponsorDockInner({ className, label = "Powered by" }: SponsorDockProps) {
  const fetchSponsors = useServerFn(listVisibleSponsors);
  const { data: sponsors } = useQuery({
    queryKey: ["sponsors-visible"],
    // Swallow auth/network errors here: the dock is decorative — never let it
    // bubble a `Response` object up to the boundary and blank the home page.
    queryFn: async () => {
      try {
        return await fetchSponsors();
      } catch {
        return [] as SponsorDTO[];
      }
    },
    retry: false,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  });

  if (!sponsors || sponsors.length === 0) return null;



  return (
    <PartnerWall sponsors={sponsors} className={className} label={label} />
  );
}

export const SponsorDock = memo(SponsorDockInner);

/* ───────────────────────── Partner wall ───────────────────────── */

export function PartnerWall({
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
  const isSingle = sponsors.length === 1;
  const accent = haloColor(sponsors[0]?.glow_color);

  return (
    <section
      aria-label="ILWIR partners"
      className={cn(
        "relative mx-5 mb-3 mt-10 overflow-hidden rounded-[26px]",
        "border border-white/[0.07]",
        "bg-[linear-gradient(180deg,rgba(10,14,13,0.82)_0%,rgba(4,7,7,0.88)_100%)]",
        "shadow-[0_40px_80px_-40px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.05)]",
        "backdrop-blur-xl",
        className,
      )}
      style={{ contentVisibility: "auto", containIntrinsicSize: isSingle ? "260px" : "300px" }}
    >
      {/* Metallic gold frame — top + bottom hairlines */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-8 top-0 h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, color-mix(in oklab, var(--gold,#d4af37) 75%, transparent) 50%, transparent 100%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-12 bottom-0 h-px opacity-60"
        style={{
          background:
            "linear-gradient(90deg, transparent, color-mix(in oklab, var(--gold,#d4af37) 50%, transparent), transparent)",
        }}
      />
      {/* Inner gold ring */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-[1px] rounded-[25px] opacity-40"
        style={{
          boxShadow:
            "inset 0 0 0 1px color-mix(in oklab, var(--gold,#d4af37) 18%, transparent)",
        }}
      />

      {/* Emerald edge glow */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -inset-16 opacity-60"
        animate={animate ? { opacity: [0.42, 0.72, 0.42] } : undefined}
        transition={animate ? { duration: 7, repeat: Infinity, ease: "easeInOut" } : undefined}
        style={{
          background: `radial-gradient(55% 60% at 50% 0%, ${accent} 0%, transparent 70%), radial-gradient(50% 50% at 50% 100%, rgba(16,185,129,0.16) 0%, transparent 70%)`,
        }}
      />

      {/* Cinematic light sweep */}
      {animate && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-1/3"
          initial={{ x: "-130%" }}
          animate={{ x: "270%" }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut", repeatDelay: 4 }}
          style={{
            background:
              "linear-gradient(110deg, transparent 0%, rgba(255,255,255,0.035) 45%, rgba(255,255,255,0.10) 50%, rgba(255,255,255,0.035) 55%, transparent 100%)",
          }}
        />
      )}

      {/* Floating ambient particles */}
      {animate && <Particles />}

      <div className="relative px-6 pb-6 pt-5">
        <p className="mb-1 text-center text-[9px] font-semibold uppercase tracking-[0.42em] text-mist/70">
          Trusted partners
        </p>
        <div className="mb-4 flex items-center justify-center gap-3">
          <span
            aria-hidden
            className="h-px w-8"
            style={{
              background:
                "linear-gradient(90deg, transparent, color-mix(in oklab, var(--gold,#d4af37) 60%, transparent))",
            }}
          />
          <p
            className="text-center text-[10px] font-semibold uppercase tracking-[0.42em]"
            style={{ color: "color-mix(in oklab, var(--gold,#d4af37) 80%, white 20%)" }}
          >
            {label}
          </p>
          <span
            aria-hidden
            className="h-px w-8"
            style={{
              background:
                "linear-gradient(90deg, color-mix(in oklab, var(--gold,#d4af37) 60%, transparent), transparent)",
            }}
          />
        </div>

        {isSingle ? (
          <SoloSponsor sponsor={sponsors[0]} animate={animate} />
        ) : (
          <SponsorMarquee sponsors={sponsors} animate={animate} />
        )}
      </div>
    </section>
  );
}

/* ───────────────────── Solo (single sponsor) ───────────────────── */

function SoloSponsor({ sponsor, animate }: { sponsor: SponsorDTO; animate: boolean }) {
  return (
    <motion.div
      className="flex flex-col items-center justify-center py-3"
      animate={animate ? { y: [0, -3, 0] } : undefined}
      transition={animate ? { duration: 6, repeat: Infinity, ease: "easeInOut" } : undefined}
    >
      <SponsorPlate sponsor={sponsor} size="hero" />
      {sponsor.tagline && (
        <p className="mt-4 max-w-[260px] text-center text-[11px] uppercase tracking-[0.28em] text-pearl/60">
          {sponsor.tagline}
        </p>
      )}
    </motion.div>
  );
}

/* ───────────────────── Marquee (2+ sponsors) ───────────────────── */

const ROTATE_MS = 6400;
const FADE_EASE = [0.16, 0.84, 0.32, 1] as const;

function SponsorMarquee({ sponsors, animate }: { sponsors: SponsorDTO[]; animate: boolean }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (!animate || sponsors.length <= 1) return;
    const id = window.setInterval(
      () => setIdx((i) => (i + 1) % sponsors.length),
      ROTATE_MS,
    );
    return () => window.clearInterval(id);
  }, [animate, sponsors.length]);

  const current = sponsors[idx] ?? sponsors[0];
  if (!current) return null;


  return (
    <div className="relative mx-auto flex w-full flex-col items-center">
      <div className="relative flex w-full items-center justify-center" style={{ minHeight: 168 }}>
        <AnimatePresence initial={false}>
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.985 }}
            transition={{ duration: 1.1, ease: FADE_EASE }}
            className="absolute inset-0 flex flex-col items-center justify-center"
          >
            <SponsorPlate sponsor={current} size="hero" />
            {current.tagline && (
              <p className="mt-4 max-w-[260px] text-center text-[11px] uppercase tracking-[0.28em] text-pearl/60">
                {current.tagline}
              </p>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Position indicators */}
      <div className="mt-4 flex items-center gap-1.5">
        {sponsors.map((s, i) => (
          <span
            key={s.id}
            className={cn(
              "h-1 rounded-full transition-all duration-500",
              i === idx ? "w-5 bg-emerald-300/80" : "w-1.5 bg-white/15",
            )}
          />
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────── Logo plate ─────────────────────────── */

type PlateSize = "md" | "hero";

// Logo targets ~90% fill. Padding tuned per-variant so non-square logos
// (wordmarks, tall badges) letterbox cleanly without touching the frame.
const plateDims: Record<PlateSize, { wrap: string; logoH: number; logoMaxWPct: number; pad: string }> = {
  // md: slightly tighter side padding, more vertical breathing for wordmarks
  md: { wrap: "h-[110px] w-full max-w-[280px]", logoH: 96, logoMaxWPct: 92, pad: "px-3 py-2" },
  // hero: generous side padding so wide wordmarks never kiss the gold ring
  hero: { wrap: "h-[168px] w-full max-w-[300px]", logoH: 148, logoMaxWPct: 90, pad: "px-5 py-3" },
};

export function SponsorPlate({ sponsor, size }: { sponsor: SponsorDTO; size: PlateSize }) {
  const dims = plateDims[size];
  const glow = haloColor(sponsor.glow_color);
  const [broken, setBroken] = useState(false);
  const showImage = sponsor.logo_url && !broken;

  const plate = (
    <div
      className={cn(
        "group relative flex items-center justify-center rounded-2xl",
        dims.wrap,
        dims.pad,
        "border border-white/[0.07]",
        "bg-[linear-gradient(180deg,rgba(255,255,255,0.04),rgba(255,255,255,0.01))]",
        "backdrop-blur-md transition-all duration-500 hover:border-white/20",
      )}
      style={{
        boxShadow: `0 18px 40px -22px ${glow}, inset 0 1px 0 rgba(255,255,255,0.06), inset 0 0 0 1px color-mix(in oklab, var(--gold,#d4af37) 10%, transparent)`,
      }}
    >
      {/* Brand halo */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-2xl opacity-70"
        style={{
          background: `radial-gradient(60% 80% at 50% 50%, ${glow} 0%, transparent 72%)`,
        }}
      />
      {/* Reflection pass */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-3 top-0 h-1/2 rounded-t-2xl opacity-50"
        style={{
          background:
            "linear-gradient(180deg, rgba(255,255,255,0.08), transparent)",
        }}
      />

      {showImage ? (
        <SmartImage
          src={sponsor.logo_url!}
          alt={sponsor.name}
          width={size === "hero" ? 560 : 420}
          height={dims.logoH}
          quality={88}
          loading="lazy"
          surface="sponsor-dock"
          onError={(e) => {
            // eslint-disable-next-line no-console
            console.warn("[SponsorPlate] logo failed", {
              sponsor: sponsor.name,
              id: sponsor.id,
              logo_url: sponsor.logo_url,
              error: (e as any)?.type ?? "error",
            });
            setBroken(true);
          }}
          className="relative block h-auto w-auto object-contain"
          style={{
            backgroundColor: "transparent",
            maxHeight: dims.logoH,
            maxWidth: `${dims.logoMaxWPct}%`,
            filter:
              "drop-shadow(0 6px 22px rgba(0,0,0,0.6)) drop-shadow(0 0 14px color-mix(in oklab, var(--gold,#d4af37) 18%, transparent)) brightness(1.06) contrast(1.04)",
          }}
        />
      ) : (
        <InitialsFallback name={sponsor.name} size={size} />
      )}
    </div>
  );

  if (sponsor.website) {
    return (
      <a
        href={sponsor.website}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={`Visit ${sponsor.name}${sponsor.tagline ? ` — ${sponsor.tagline}` : ""}`}
        className="rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/60"
      >
        {plate}
      </a>
    );
  }
  return plate;
}

function InitialsFallback({ name, size }: { name: string; size: PlateSize }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  const fs = size === "hero" ? "text-3xl" : "text-xl";
  return (
    <div className="relative flex items-center gap-2">
      <span
        className={cn(
          "font-display font-bold uppercase tracking-[0.22em]",
          fs,
        )}
        style={{
          color: "color-mix(in oklab, var(--gold,#d4af37) 70%, white 30%)",
          textShadow: "0 2px 12px rgba(0,0,0,0.6)",
        }}
      >
        {initials}
      </span>
    </div>
  );
}

/* ─────────────────────────── Particles ─────────────────────────── */

const PARTICLES = Array.from({ length: 6 }, (_, i) => ({
  id: i,
  left: 8 + ((i * 17) % 84),
  delay: (i * 1.3) % 6,
  duration: 7 + (i % 3) * 1.5,
}));

function Particles() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {PARTICLES.map((p) => (
        <motion.span
          key={p.id}
          className="absolute h-[3px] w-[3px] rounded-full"
          style={{
            left: `${p.left}%`,
            bottom: "-6px",
            background:
              "radial-gradient(circle, color-mix(in oklab, var(--gold,#d4af37) 80%, white 20%) 0%, transparent 70%)",
            boxShadow:
              "0 0 8px color-mix(in oklab, var(--gold,#d4af37) 60%, transparent)",
          }}
          animate={{ y: [-0, -160], opacity: [0, 0.8, 0] }}
          transition={{
            duration: p.duration,
            repeat: Infinity,
            delay: p.delay,
            ease: "easeOut",
          }}
        />
      ))}
    </div>
  );
}

/* ─────────────────────────── Helpers ─────────────────────────── */

function haloColor(hex: string | null): string {
  if (hex && /^#([0-9a-fA-F]{6})$/.test(hex)) {
    return `${hex}4D`;
  }
  return "rgba(16, 185, 129, 0.28)";
}
