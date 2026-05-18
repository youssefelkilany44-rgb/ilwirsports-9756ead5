/**
 * NotificationListSkeleton — shimmer placeholder matching the
 * /notifications list layout (replaces the plain "Loading…" text).
 * Renders 5 row placeholders: leading icon circle + two text lines.
 */
import { motion } from "framer-motion";

function Shimmer({ delay = 0 }: { delay?: number }) {
  return (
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
  );
}

function NotificationRowSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <li
      aria-hidden
      className="relative flex items-center gap-3 overflow-hidden px-5 py-4"
      data-notification-row-skeleton
    >
      <Shimmer delay={delay} />
      <div className="h-10 w-10 shrink-0 rounded-full bg-muted/70" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-3 w-3/4 rounded-full bg-muted/60" />
        <div className="h-2.5 w-1/3 rounded-full bg-muted/50" />
      </div>
    </li>
  );
}

export function NotificationListSkeleton() {
  return (
    <ul
      className="divide-y divide-white/5"
      data-notification-list-skeleton
    >
      {Array.from({ length: 5 }).map((_, i) => (
        <NotificationRowSkeleton key={i} delay={i * 0.1} />
      ))}
    </ul>
  );
}
