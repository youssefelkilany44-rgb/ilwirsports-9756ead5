/**
 * SessionDetailSkeleton — shimmer placeholder that mirrors the rough
 * structure of the session detail page (hero header, meta rows, capacity
 * bar, action buttons) so the page feels stable while data is fetching
 * instead of flashing a centered spinner.
 */
import { motion } from "framer-motion";

function ShimmerBlock({
  className,
  delay = 0,
}: {
  className?: string;
  delay?: number;
}) {
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-muted/60 ${className ?? ""}`}>
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        initial={{ x: "-120%" }}
        animate={{ x: "120%" }}
        transition={{
          duration: 1.6,
          repeat: Infinity,
          ease: "easeInOut",
          delay,
        }}
        style={{
          background:
            "linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--emerald-glow) 14%, transparent) 50%, transparent 70%)",
          filter: "blur(6px)",
        }}
      />
    </div>
  );
}

export function SessionDetailSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading session"
      data-session-detail-skeleton
      className="min-h-screen pb-32"
    >
      {/* Hero header */}
      <div className="relative px-5 pt-6">
        <ShimmerBlock className="h-7 w-7 rounded-xl" />
        <ShimmerBlock className="mt-5 h-7 w-3/4 rounded-full" delay={0.05} />
        <ShimmerBlock className="mt-2 h-4 w-1/2 rounded-full" delay={0.1} />
      </div>

      {/* Meta rows */}
      <div className="mt-6 space-y-3 px-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <ShimmerBlock className="h-10 w-10 rounded-2xl" delay={0.1 + i * 0.05} />
            <div className="flex-1 space-y-2">
              <ShimmerBlock className="h-3 w-1/2 rounded-full" delay={0.12 + i * 0.05} />
              <ShimmerBlock className="h-2.5 w-1/3 rounded-full" delay={0.14 + i * 0.05} />
            </div>
          </div>
        ))}
      </div>

      {/* Capacity bar */}
      <div className="mt-6 space-y-2 px-5">
        <ShimmerBlock className="h-3 w-24 rounded-full" delay={0.25} />
        <ShimmerBlock className="h-2 w-full rounded-full" delay={0.28} />
      </div>

      {/* Primary CTA */}
      <div className="mt-8 px-5">
        <ShimmerBlock className="h-12 w-full rounded-full" delay={0.32} />
      </div>
    </div>
  );
}
