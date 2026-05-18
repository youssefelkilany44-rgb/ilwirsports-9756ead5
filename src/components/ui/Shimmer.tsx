/**
 * Shimmer — shared shimmer overlay used by skeleton placeholders.
 *
 * Honours prefers-reduced-motion: users who've opted out of animations
 * get a static, low-opacity gradient instead of the swiping motion, so
 * the skeleton still reads as "loading" without inducing motion.
 */
import { motion, useReducedMotion } from "framer-motion";

export function Shimmer({
  delay = 0,
  className,
  tint = 12,
}: {
  delay?: number;
  className?: string;
  /** Emerald glow tint percentage in the gradient. */
  tint?: number;
}) {
  const reduced = useReducedMotion();
  const bg = `linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--emerald-glow) ${tint}%, transparent) 50%, transparent 70%)`;

  if (reduced) {
    return (
      <div
        aria-hidden
        data-shimmer="reduced"
        className={
          "pointer-events-none absolute inset-0 z-10 opacity-40 " + (className ?? "")
        }
        style={{ background: bg, filter: "blur(6px)" }}
      />
    );
  }
  return (
    <motion.div
      aria-hidden
      data-shimmer="animated"
      className={"pointer-events-none absolute inset-0 z-10 " + (className ?? "")}
      initial={{ x: "-120%" }}
      animate={{ x: "120%" }}
      transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut", delay }}
      style={{ background: bg, filter: "blur(6px)" }}
    />
  );
}
