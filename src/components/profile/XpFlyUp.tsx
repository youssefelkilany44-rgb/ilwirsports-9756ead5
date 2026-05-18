import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

export type XpBurst = {
  id: number;
  xp: number;
  tone: "emerald" | "gold";
  // Position the burst near where the user tapped (page coords).
  x: number;
  y: number;
};

/**
 * Floating "+XP" badges that fly up and fade when a mission is completed.
 * Renders fixed-position so it can originate from any tapped mission card.
 * Respects prefers-reduced-motion (becomes a brief static label).
 */
export function XpFlyUpLayer({ bursts }: { bursts: XpBurst[] }) {
  const reduced = useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-0 z-[60]" aria-hidden>
      <AnimatePresence>
        {bursts.map((b) => (
          <motion.div
            key={b.id}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 0, scale: 0.8 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: -52, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -78 }}
            transition={{ duration: reduced ? 0.15 : 1.1, ease: [0.22, 1, 0.36, 1] }}
            style={{ left: b.x, top: b.y }}
            className="absolute -translate-x-1/2 -translate-y-1/2"
          >
            <div
              className={
                "rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold shadow-lg backdrop-blur-md " +
                (b.tone === "gold"
                  ? "border-gold/60 bg-gold/15 text-gold"
                  : "border-emerald-glow/60 bg-emerald-core/15 text-emerald-glow")
              }
            >
              +{b.xp} XP
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
