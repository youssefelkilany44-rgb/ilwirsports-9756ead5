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
      className="relative overflow-hidden rounded-2xl border border-border bg-card"
      data-club-card-skeleton
    >
      <Shimmer delay={delay} />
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
