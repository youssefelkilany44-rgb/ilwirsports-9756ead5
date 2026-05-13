/**
 * SessionsBarakahAura — sessions-only ambient layer.
 *
 * Mounts only when global Barakah Mode is ON and the user is on the
 * Sessions tab. Provides drifting emerald gradients, a slow stadium
 * light sweep, and floating motes. Pure presentation; no events.
 */
import { useMemo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useApp } from "@/lib/store";

export function SessionsBarakahAura() {
  const barakah = useApp((s) => s.barakah);
  const reduce = useReducedMotion();

  const particles = useMemo(
    () =>
      Array.from({ length: 16 }).map((_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 2 + Math.random() * 4,
        delay: Math.random() * 10,
        duration: 16 + Math.random() * 14,
        tx: (Math.random() - 0.5) * 50,
        opacity: 0.25 + Math.random() * 0.4,
      })),
    [],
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
            className="barakah-aura-blob absolute -top-32 left-[-15%] h-[55vh] w-[80vw] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(closest-side, oklch(0.78 0.17 156 / 0.22), transparent 70%)",
            }}
          />
          {/* Drifting emerald blob — bottom right with gold kiss */}
          <div
            className="barakah-aura-blob absolute bottom-[-20%] right-[-10%] h-[50vh] w-[75vw] rounded-full blur-3xl"
            style={{
              animationDelay: "-12s",
              background:
                "radial-gradient(closest-side, oklch(0.72 0.14 168 / 0.18), transparent 65%), radial-gradient(closest-side, oklch(0.78 0.12 82 / 0.10), transparent 70%)",
            }}
          />
          {/* Stadium light sweep */}
          <div
            className="barakah-aura-sweep absolute -top-20 left-1/2 h-[140vh] w-[40vw] -translate-x-1/2 blur-2xl"
            style={{
              background:
                "linear-gradient(90deg, transparent 0%, oklch(0.95 0.06 156 / 0.10) 50%, transparent 100%)",
            }}
          />
          {/* Particles */}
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
                  boxShadow: "0 0 10px var(--emerald-glow)",
                }}
              />
            ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
