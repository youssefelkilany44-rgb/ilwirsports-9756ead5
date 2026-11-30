/**
 * R157 — Modern competitive LIVE leaderboard indicator.
 * Replaces generic radio-tower icon with a dual-ring optical telemetry beacon
 * in restrained emerald-gold, strictly respecting prefers-reduced-motion.
 */
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { cn } from "@/lib/utils";

export function LiveBadge({
  className,
  syncing = false,
}: {
  className?: string;
  syncing?: boolean;
}) {
  const { reduced } = useMotionPreference();
  return (
    <span
      data-testid="leaderboard-live-badge"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-gold/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold-ink",
        className,
      )}
      aria-label={syncing ? "Syncing live leaderboard" : "Live leaderboard"}
    >
      <span className="relative flex h-2 w-2 items-center justify-center" aria-hidden="true">
        {!reduced && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-glow/75 opacity-75" />
        )}
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-glow ring-1 ring-gold/60" />
      </span>
      <span className={cn("font-mono", !reduced && "ilwir-live-shimmer")}>
        {syncing ? "Syncing" : "Live"}
      </span>
    </span>
  );
}
