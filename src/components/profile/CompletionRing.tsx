import { motion, useReducedMotion } from "framer-motion";

/**
 * Animated completion ring for the Weekly Momentum card.
 * Gracefully degrades to a static ring when prefers-reduced-motion is on.
 */
export function CompletionRing({
  size = 56,
  stroke = 5,
  pct,
  done,
  total,
  showMilestone,
}: {
  size?: number;
  stroke?: number;
  pct: number;
  done: number;
  total: number;
  showMilestone?: boolean;
}) {
  const reduced = useReducedMotion();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = c - (clamped / 100) * c;

  const gradId = "ring-grad-emerald-gold";

  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="oklch(var(--emerald-core))" />
            <stop offset="60%" stopColor="oklch(var(--emerald-glow))" />
            <stop offset="100%" stopColor="oklch(var(--gold))" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="oklch(var(--border) / 0.6)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: offset }}
          transition={reduced ? { duration: 0 } : { duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <p className="font-mono text-[11px] font-bold tabular-nums text-pearl">
          {done}
          <span className="text-mist">/{total}</span>
        </p>
      </div>
      {showMilestone && !reduced && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{ boxShadow: "0 0 24px 4px oklch(var(--gold) / 0.55)" }}
          initial={{ opacity: 0.0 }}
          animate={{ opacity: [0.0, 0.9, 0.4] }}
          transition={{ duration: 1.6, repeat: Infinity, repeatType: "mirror" }}
        />
      )}
    </div>
  );
}
