/**
 * SessionsBarakahAura — sessions-only ambient layer.
 *
 * Mounts only when global Barakah Mode is ON. Particle count, opacity
 * and motion duration scale with the chosen intensity preset
 * (subtle / standard / cinematic). Honors prefers-reduced-motion by
 * disabling particle motion entirely and falling back to static glows.
 */
import { useMemo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useApp } from "@/lib/store";
import { useFpsThrottle } from "@/lib/use-fps-throttle";

const PRESETS = {
  subtle:    { particles: 8,  blobOpacity: 0.55, sweepOpacity: 0.35, blobBlur: "blur-2xl" },
  standard:  { particles: 18, blobOpacity: 1.00, sweepOpacity: 0.70, blobBlur: "blur-3xl" },
  cinematic: { particles: 28, blobOpacity: 1.40, sweepOpacity: 1.00, blobBlur: "blur-3xl" },
} as const;

export function SessionsBarakahAura({
  /** Optional preview override — auditions an intensity without changing the global setting. */
  intensityOverride,
}: {
  intensityOverride?: "subtle" | "standard" | "cinematic" | null;
} = {}) {
  const barakah = useApp((s) => s.barakah);
  const intensity = useApp((s) => s.barakahIntensity);
  const renderMode = useApp((s) => s.barakahRenderMode);
  const a11yReduce = useApp((s) => s.barakahA11yReduce);
  const speed = useApp((s) => s.barakahSpeed);
  const glow = useApp((s) => s.barakahGlow);
  const systemReduce = useReducedMotion();
  const reduce = systemReduce || a11yReduce;
  const fpsFactor = useFpsThrottle(barakah);
  const effective = intensityOverride ?? intensity;
  const base = PRESETS[effective] ?? PRESETS.standard;

  // CPU mode → no particles, lighter blobs. GPU mode → full effect.
  const cpuMode = renderMode === "cpu";
  const particleBudget = cpuMode || reduce ? 0 : Math.round(base.particles * fpsFactor);
  const cfg = {
    ...base,
    particles: Math.max(0, particleBudget),
    blobOpacity: base.blobOpacity * (0.5 + 0.5 * fpsFactor) * glow,
    sweepOpacity: base.sweepOpacity * fpsFactor * glow,
    blobBlur: cpuMode ? "blur-xl" : base.blobBlur,
  };

  const particles = useMemo(
    () =>
      Array.from({ length: cfg.particles }).map((_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 2 + Math.random() * 5,
        delay: Math.random() * 10,
        duration: (14 + Math.random() * 14) / Math.max(0.5, speed),
        tx: (Math.random() - 0.5) * 60,
        opacity: 0.35 + Math.random() * 0.5,
      })),
    [cfg.particles, speed],
  );

  return (
    <AnimatePresence>
      {barakah && (
        <motion.div
          key="sessions-aura"
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
          initial={{ opacity: 0, filter: "blur(8px)" }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, filter: "blur(6px)" }}
          transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* Drifting emerald blob — top */}
          <div
            className={`barakah-aura-blob absolute -top-32 left-[-15%] h-[60vh] w-[90vw] rounded-full ${cfg.blobBlur}`}
            style={{
              opacity: cfg.blobOpacity,
              background:
                "radial-gradient(closest-side, oklch(0.78 0.17 156 / 0.32), transparent 70%)",
            }}
          />
          {/* Drifting emerald blob — bottom right with gold kiss */}
          <div
            className={`barakah-aura-blob absolute bottom-[-20%] right-[-10%] h-[55vh] w-[85vw] rounded-full ${cfg.blobBlur}`}
            style={{
              opacity: cfg.blobOpacity,
              animationDelay: "-12s",
              background:
                "radial-gradient(closest-side, oklch(0.72 0.14 168 / 0.26), transparent 65%), radial-gradient(closest-side, oklch(0.78 0.12 82 / 0.16), transparent 70%)",
            }}
          />
          {/* Stadium light sweep */}
          <div
            className="barakah-aura-sweep absolute -top-20 left-1/2 h-[140vh] w-[55vw] -translate-x-1/2 blur-2xl"
            style={{
              opacity: cfg.sweepOpacity,
              background:
                "linear-gradient(90deg, transparent 0%, oklch(0.95 0.06 156 / 0.18) 50%, transparent 100%)",
            }}
          />
          {/* Premium laser beams — diagonal neon sweeps */}
          {!reduce && (
            <>
              <span className="barakah-laser" />
              <span className="barakah-laser barakah-laser--b" />
              <span className="barakah-laser barakah-laser--c" />
            </>
          )}
          {/* Particles — skipped entirely under reduced-motion */}
          {!reduce &&
            particles.map((p) => (
              <span
                key={p.id}
                className="absolute bottom-[-20px] rounded-full"
                style={{
                  left: `${p.left}%`,
                  width: p.size,
                  height: p.size,
                  opacity: p.opacity,
                  animation: `ilwir-float ${p.duration}s linear ${p.delay}s infinite`,
                  // @ts-expect-error css var
                  "--tx": `${p.tx}px`,
                  background: "var(--emerald-glow)",
                  boxShadow: "0 0 12px var(--emerald-glow)",
                  willChange: "transform, opacity",
                }}
              />
            ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
