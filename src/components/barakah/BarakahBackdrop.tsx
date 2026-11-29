import { motion, useReducedMotion } from "framer-motion";
import { useApp } from "@/lib/store";
import { useThemePrefsStore } from "@/lib/theme-prefs";

/**
 * Ambient layer rendered behind app content when Barakah Mode is on.
 *
 * R146 Luxury Liquid Gold pass:
 * - Expands smoothly from the Barakah button's exact viewport origin via a
 *   single GPU-only transform/opacity bloom (1.25s ease-out), then settles
 *   completely static with zero idle per-frame compositor churn.
 * - Day mode renders warm Champagne Gold halos; Night mode renders rich
 *   Liquid Burnished Gold halos. Reduced-motion users get an instant settle.
 */
export function BarakahBackdrop() {
  const barakah = useApp((s) => s.barakah);
  const origin = useApp((s) => s.barakahOrigin);
  const mode = useThemePrefsStore((s) => s.mode);
  const reduced = Boolean(useReducedMotion());

  if (!barakah) return null;

  const isDay = mode === "day";
  const transformOrigin = origin ? `${origin.x}px ${origin.y}px` : "85% 28px";

  return (
    <motion.div
      key={origin?.seq ?? 0}
      aria-hidden
      data-testid="barakah-backdrop"
      data-barakah-tone={isDay ? "champagne-gold" : "burnished-gold"}
      initial={reduced ? false : { scale: 0.08, opacity: 0.92 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={reduced ? { duration: 0 } : { duration: 1.25, ease: [0.16, 1, 0.3, 1] }}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ background: "var(--gradient-barakah)", transformOrigin }}
    >
      {/* Top luxury gold sheen */}
      <div
        className="absolute -top-40 left-1/2 h-[60vh] w-[140vw] -translate-x-1/2 rounded-full blur-3xl"
        style={{
          background: isDay
            ? "radial-gradient(closest-side, oklch(0.84 0.11 82 / 0.24), transparent 70%)"
            : "radial-gradient(closest-side, oklch(0.76 0.13 82 / 0.20), transparent 70%)",
        }}
      />
      {/* Bottom liquid amber-gold reflection */}
      <div
        className="absolute bottom-0 right-0 h-[42vh] w-[85vw] blur-3xl"
        style={{
          background: isDay
            ? "radial-gradient(closest-side, oklch(0.80 0.095 76 / 0.18), transparent 70%)"
            : "radial-gradient(closest-side, oklch(0.64 0.11 74 / 0.16), transparent 70%)",
        }}
      />
    </motion.div>
  );
}
