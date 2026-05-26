/**
 * ClubCardSkeleton — shimmer placeholder matching ClubCard layout so the
 * Discover grid stays stable while clubs are fetched. Honours
 * prefers-reduced-motion via the shared <Shimmer /> component.
 */
import { Shimmer } from "@/components/ui/Shimmer";

export function ClubCardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div
      aria-hidden
      className="relative flex items-center gap-3 overflow-hidden border-b border-gold/10 bg-card/40 px-4 py-3.5 last:border-b-0"
      data-club-card-skeleton
    >
      <Shimmer delay={delay} />
      <div className="h-12 w-12 shrink-0 rounded-xl border border-gold/15 bg-muted/70" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-3 w-2/3 rounded-full bg-muted/70" />
        <div className="h-2.5 w-1/2 rounded-full bg-muted/50" />
      </div>
      <div className="h-3 w-3 rounded-full bg-muted/50" />
    </div>
  );
}
