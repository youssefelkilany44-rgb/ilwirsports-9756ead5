import { motion } from "framer-motion";
import { useEffect, useState } from "react";

const PILLARS = [
  { label: "Brotherhood", glyph: "اخوة" },
  { label: "Discipline", glyph: "نظام" },
  { label: "Excellence", glyph: "إتقان" },
  { label: "Deen", glyph: "دين" },
  { label: "Legacy", glyph: "إرث" },
];

// Drift positions (vw / vh) — slow, calm, ecosystem-wide.
const PATHS = [
  { x: ["-6vw", "12vw", "-4vw"], y: ["8vh", "60vh", "20vh"], rotate: [-6, 4, -2], dur: 48, delay: 0 },
  { x: ["80vw", "60vw", "78vw"], y: ["12vh", "40vh", "70vh"], rotate: [3, -5, 2], dur: 56, delay: 4 },
  { x: ["18vw", "40vw", "22vw"], y: ["80vh", "28vh", "75vh"], rotate: [-4, 6, -3], dur: 64, delay: 8 },
  { x: ["55vw", "30vw", "60vw"], y: ["55vh", "18vh", "62vh"], rotate: [5, -3, 4], dur: 60, delay: 12 },
  { x: ["8vw", "70vw", "20vw"], y: ["35vh", "78vh", "30vh"], rotate: [-2, 6, -5], dur: 72, delay: 16 },
];

export function PillarsBackdrop() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ contain: "strict" }}
    >
      {/* Ambient stadium lighting */}
      <div className="absolute inset-0 bg-[radial-gradient(60vmax_40vmax_at_15%_10%,color-mix(in_oklab,var(--emerald-glow)_8%,transparent),transparent_60%),radial-gradient(50vmax_35vmax_at_85%_90%,color-mix(in_oklab,var(--gold)_6%,transparent),transparent_60%)]" />

      {PILLARS.map((p, i) => {
        const path = PATHS[i % PATHS.length];
        return (
          <motion.div
            key={p.label}
            initial={{ opacity: 0 }}
            animate={{
              opacity: [0, 0.18, 0.22, 0.18, 0],
              x: path.x,
              y: path.y,
              rotate: path.rotate,
            }}
            transition={{
              duration: path.dur,
              delay: path.delay,
              repeat: Infinity,
              ease: "easeInOut",
              times: [0, 0.2, 0.5, 0.8, 1],
            }}
            className="absolute left-0 top-0"
            style={{ willChange: "transform, opacity" }}
          >
            <PillarText label={p.label} glyph={p.glyph} index={i} />
          </motion.div>
        );
      })}

      {/* Subtle film grain / vignette overlay */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_40%,color-mix(in_oklab,var(--onyx)_70%,transparent)_100%)]" />
    </div>
  );
}

function PillarText({ label, glyph, index }: { label: string; glyph: string; index: number }) {
  // Alternate emerald and gold for variety.
  const goldish = index % 2 === 1;
  const fill = goldish
    ? "linear-gradient(180deg, oklch(0.94 0.10 84) 0%, oklch(0.78 0.12 82) 45%, oklch(0.55 0.12 82) 100%)"
    : "linear-gradient(180deg, oklch(0.92 0.13 156) 0%, oklch(0.68 0.16 158) 45%, oklch(0.42 0.12 160) 100%)";
  const stroke = goldish
    ? "oklch(0.86 0.08 84 / 0.4)"
    : "oklch(0.78 0.17 156 / 0.4)";

  return (
    <div className="relative select-none">
      <span
        className="block font-display text-[18vmin] font-black uppercase leading-[0.85] tracking-tighter"
        style={{
          backgroundImage: fill,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          WebkitTextStroke: `1px ${stroke}`,
          filter: "drop-shadow(0 8px 22px rgba(0,0,0,0.55))",
        }}
      >
        {label}
      </span>
      <span
        className="absolute -bottom-[1vmin] left-1/2 -translate-x-1/2 font-display text-[3vmin] tracking-[0.5em]"
        style={{
          color: goldish ? "oklch(0.86 0.08 84 / 0.45)" : "oklch(0.78 0.17 156 / 0.45)",
        }}
      >
        {glyph}
      </span>
      {/* Metallic shine sweep */}
      <motion.span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        initial={{ x: "-120%" }}
        animate={{ x: "120%" }}
        transition={{ duration: 6, repeat: Infinity, repeatDelay: 8, ease: "easeInOut" }}
        style={{
          background:
            "linear-gradient(105deg, transparent 40%, color-mix(in oklab, var(--pearl) 55%, transparent) 50%, transparent 60%)",
          mixBlendMode: "overlay",
          WebkitMaskImage:
            "linear-gradient(180deg, white, white)",
        }}
      />
    </div>
  );
}
