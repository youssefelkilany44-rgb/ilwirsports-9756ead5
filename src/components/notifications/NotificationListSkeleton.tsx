/**
 * NotificationListSkeleton — shimmer placeholder matching the
 * /notifications list layout. Honours prefers-reduced-motion via the
 * shared <Shimmer /> component.
 */
import { Shimmer } from "@/components/ui/Shimmer";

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
