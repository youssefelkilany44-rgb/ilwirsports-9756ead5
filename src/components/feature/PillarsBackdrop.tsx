import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { useIsScrolling } from "@/hooks/use-is-scrolling";

/**
 * 5 Pillars of ILWIR — cinematic 3D metallic typography that floats
 * dynamically across the entire app. Deep emerald + brushed gold,
 * holographic shine sweeps, stadium lighting, layered depth.
 *
 * Decorative only · pointer-events-none · fixed z-0.
 */

type Pillar = {
  label: string;
  glyph: string;
  // Symbolic mark — kept as text glyph so we never ship extra assets.
  mark: string;
};

const PILLARS: Pillar[] = [
  { label: "Iman", glyph: "إيمان", mark: "✦" },
  { label: "Leadership", glyph: "قيادة", mark: "◆" },
  { label: "Workrate", glyph: "اجتهاد", mark: "⚡" },
  { label: "Ikhlas", glyph: "إخلاص", mark: "❖" },
  { label: "Respect", glyph: "احترام", mark: "✶" },
];

// Randomised drift orbits — every mount picks a fresh path so the
// ecosystem always feels alive without ever looking choreographed.
function makePath(seed: number) {
  const rand = (a: number, b: number) =>
    a + ((Math.sin(seed * 9301 + 49297) + 1) / 2) * (b - a) * Math.random();
  const xs = [rand(-8, 90), rand(-8, 90), rand(-8, 90), rand(-8, 90)].map((v) => `${v}vw`);
  const ys = [rand(0, 85), rand(0, 85), rand(0, 85), rand(0, 85)].map((v) => `${v}vh`);
  const rs = [rand(-7, 7), rand(-7, 7), rand(-7, 7), rand(-7, 7)];
  const sc = [rand(0.85, 1.15), rand(0.9, 1.2), rand(0.85, 1.15), rand(0.9, 1.1)];
  return {
    x: xs,
    y: ys,
    rotate: rs,
    scale: sc,
    dur: 56 + Math.random() * 36,
    delay: Math.random() * 8,
  };
}

export function PillarsBackdrop() {
  const [mounted, setMounted] = useState(false);
  const reduceOs = useReducedMotion();
  const isScrolling = useIsScrolling();
  // Freeze the ambient pillar drift during active scroll to eliminate
  // compositor contention with the scrolling content.
  const reduce = reduceOs || isScrolling;
  useEffect(() => setMounted(true), []);

  const paths = useMemo(() => PILLARS.map((_, i) => makePath(i + 1)), []);
  if (!mounted) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ contain: "strict" }}
    >
      {/* Stadium ambient lighting — emerald top-left, gold bottom-right */}
      <div className="absolute inset-0 bg-[radial-gradient(70vmax_50vmax_at_12%_8%,color-mix(in_oklab,var(--emerald-glow)_10%,transparent),transparent_60%),radial-gradient(60vmax_45vmax_at_88%_92%,color-mix(in_oklab,var(--gold)_8%,transparent),transparent_60%)]" />

      {/* Soft volumetric thunder beam */}
      <motion.div
        className="absolute -top-24 left-1/2 h-[55vh] w-[140vw] -translate-x-1/2 blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, color-mix(in oklab, var(--emerald-glow) 12%, transparent), transparent 70%)",
        }}
        animate={reduce ? undefined : { opacity: [0.55, 0.85, 0.55] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
      />

      {PILLARS.map((p, i) => {
        const path = paths[i];
        return (
          <motion.div
            key={p.label}
            initial={{ opacity: 0 }}
            animate={
              reduce
                ? { opacity: 0.16, x: path.x[0], y: path.y[0] }
                : {
                    opacity: [0, 0.22, 0.28, 0.22, 0],
                    x: path.x,
                    y: path.y,
                    rotate: path.rotate,
                    scale: path.scale,
                  }
            }
            transition={{
              duration: path.dur,
              delay: path.delay,
              repeat: Infinity,
              ease: "easeInOut",
              times: [0, 0.22, 0.5, 0.78, 1],
            }}
            className="absolute left-0 top-0"
            style={{ willChange: "transform, opacity", perspective: 1200 }}
          >
            <PillarText pillar={p} index={i} reduce={!!reduce} />
          </motion.div>
        );
      })}

      {/* Cinematic vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_38%,color-mix(in_oklab,var(--onyx)_72%,transparent)_100%)]" />
    </div>
  );
}

function PillarText({
  pillar,
  index,
  reduce,
}: {
  pillar: Pillar;
  index: number;
  reduce: boolean;
}) {
  const goldish = index % 2 === 1;

  // Deep metallic gradient — multi-stop for "machined" depth.
  const fill = goldish
    ? "linear-gradient(180deg, oklch(0.96 0.10 86) 0%, oklch(0.86 0.13 84) 28%, oklch(0.62 0.13 82) 60%, oklch(0.40 0.10 82) 100%)"
    : "linear-gradient(180deg, oklch(0.94 0.14 158) 0%, oklch(0.78 0.17 156) 30%, oklch(0.52 0.14 160) 62%, oklch(0.30 0.10 162) 100%)";

  const stroke = goldish
    ? "oklch(0.92 0.10 84 / 0.45)"
    : "oklch(0.84 0.17 156 / 0.45)";

  const haloColor = goldish
    ? "oklch(0.86 0.12 84 / 0.35)"
    : "oklch(0.78 0.17 156 / 0.35)";

  return (
    <div
      className="relative select-none"
      style={{
        transformStyle: "preserve-3d",
        transform: `rotateX(8deg) rotateY(${goldish ? -6 : 6}deg)`,
      }}
    >
      {/* Holographic halo behind the word */}
      <div
        className="absolute inset-0 -z-10 blur-2xl"
        style={{
          background: `radial-gradient(closest-side, ${haloColor}, transparent 70%)`,
          transform: "translateZ(-40px) scale(1.15)",
        }}
      />

      {/* Drop-shadow word — back layer creates physical depth */}
      <span
        className="absolute inset-0 block font-display text-[19vmin] font-black uppercase leading-[0.85] tracking-tighter"
        style={{
          color: "transparent",
          WebkitTextStroke: `1px ${stroke}`,
          transform: "translate3d(2px, 4px, -10px)",
          filter: "blur(3px) opacity(0.55)",
          background:
            "linear-gradient(180deg, oklch(0.18 0.02 160) 0%, oklch(0.10 0.01 160) 100%)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
        }}
      >
        {pillar.label}
      </span>

      {/* Front metallic word */}
      <span
        className="relative block font-display text-[19vmin] font-black uppercase leading-[0.85] tracking-tighter"
        style={{
          backgroundImage: fill,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          WebkitTextStroke: `1px ${stroke}`,
          filter:
            "drop-shadow(0 12px 28px rgba(0,0,0,0.6)) drop-shadow(0 2px 0 rgba(255,255,255,0.06))",
        }}
      >
        {pillar.label}
      </span>

      {/* Glyph + mark row */}
      <div
        className="absolute -bottom-[1.2vmin] left-1/2 flex -translate-x-1/2 items-center gap-[1.4vmin]"
        style={{ color: goldish ? "oklch(0.88 0.10 84 / 0.55)" : "oklch(0.82 0.17 156 / 0.55)" }}
      >
        <span className="font-display text-[2.4vmin] tracking-[0.45em]">
          {pillar.mark}
        </span>
        <span className="font-arabic text-[3.2vmin] tracking-[0.3em]">
          {pillar.glyph}
        </span>
        <span className="font-display text-[2.4vmin] tracking-[0.45em]">
          {pillar.mark}
        </span>
      </div>

      {/* Metallic shine sweep */}
      {!reduce && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          initial={{ x: "-130%" }}
          animate={{ x: "130%" }}
          transition={{
            duration: 5.5,
            repeat: Infinity,
            repeatDelay: 6 + index * 1.4,
            ease: "easeInOut",
          }}
          style={{
            background:
              "linear-gradient(105deg, transparent 38%, color-mix(in oklab, var(--pearl) 65%, transparent) 50%, transparent 62%)",
            mixBlendMode: "overlay",
          }}
        />
      )}

      {/* Holographic chromatic ribbon — subtle iridescence */}
      {!reduce && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          animate={{ opacity: [0.06, 0.18, 0.06] }}
          transition={{ duration: 7 + index, repeat: Infinity, ease: "easeInOut" }}
          style={{
            background:
              "linear-gradient(120deg, oklch(0.86 0.12 84 / 0.0) 30%, oklch(0.86 0.12 84 / 0.35) 45%, oklch(0.78 0.17 156 / 0.35) 55%, transparent 70%)",
            mixBlendMode: "screen",
            WebkitMaskImage: "linear-gradient(180deg, white, transparent 90%)",
          }}
        />
      )}

      {/* Thunder energy spark */}
      {!reduce && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute -top-[1vmin] right-[-1vmin] h-[1.2vmin] w-[1.2vmin] rounded-full"
          style={{
            background: "var(--emerald-glow)",
            boxShadow:
              "0 0 12px var(--emerald-glow), 0 0 24px color-mix(in oklab, var(--emerald-glow) 50%, transparent)",
          }}
          animate={{ opacity: [0, 1, 0], scale: [0.6, 1.4, 0.6] }}
          transition={{
            duration: 3.4,
            repeat: Infinity,
            repeatDelay: 5 + index * 1.2,
            ease: "easeOut",
          }}
        />
      )}
    </div>
  );
}
