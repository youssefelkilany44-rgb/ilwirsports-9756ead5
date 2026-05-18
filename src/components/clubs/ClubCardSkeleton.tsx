/**
 * ClubCardSkeleton — shimmer placeholder matching ClubCard layout so the
 * Discover grid stays stable while clubs are fetched (no spinner flash).
 */
import { motion } from "framer-motion";

export function ClubCardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div
      aria-hidden
      className="relative overflow-hidden rounded-2xl border border-border bg-card"
      data-club-card-skeleton
    >
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10"
        initial={{ x: "-120%" }}
        animate={{ x: "120%" }}
        transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut", delay }}
        style={{
          background:
            "linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--emerald-glow) 12%, transparent) 50%, transparent 70%)",
          filter: "blur(6px)",
        }}
      />
      <div className="h-20 w-full bg-muted/60" />
      <div className="-mt-7 flex items-end gap-2 px-3">
        <div className="h-11 w-11 shrink-0 rounded-xl border-2 border-card bg-muted/80" />
      </div>
      <div className="space-y-2 px-3 pb-3 pt-2">
        <div className="h-3 w-3/4 rounded-full bg-muted/70" />
        <div className="h-2.5 w-1/2 rounded-full bg-muted/50" />
      </div>
    </div>
  );
}
