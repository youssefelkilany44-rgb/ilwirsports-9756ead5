/**
 * NotificationListSkeleton — shimmer placeholder matching the /notifications
 * list layout so the page stays stable while notifications are fetched.
 * Honours prefers-reduced-motion via the shared <Shimmer /> component.
 *
 * Restored 2026-09-19: the component was removed with a dead-island cleanup
 * while the route fell back to plain "Loading." text and the Shimmer-invariant
 * test went red. Rows mirror the notification row layout (icon + title/body).
 */
import { Shimmer } from "@/components/ui/Shimmer";

function NotificationRowSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div
      aria-hidden
      className="relative overflow-hidden rounded-2xl border border-border bg-card p-4"
      data-notification-row-skeleton
    >
      <Shimmer delay={delay} />
      <div className="flex items-start gap-3">
        <div className="h-8 w-8 shrink-0 rounded-full bg-muted/70" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-3 w-2/3 rounded-full bg-muted/60" />
          <div className="h-3 w-full rounded-full bg-muted/50" />
          <div className="h-2.5 w-1/3 rounded-full bg-muted/50" />
        </div>
      </div>
    </div>
  );
}

export function NotificationListSkeleton() {
  return (
    <div
      className="mx-auto max-w-2xl space-y-3 p-5 pb-[calc(var(--bottom-nav-h)+3rem)]"
      data-notification-list-skeleton
      data-testid="notifications-loading"
      role="status"
      aria-busy="true"
      aria-label="Loading notifications"
    >
      {Array.from({ length: 4 }).map((_, i) => (
        <NotificationRowSkeleton key={i} delay={i * 0.1} />
      ))}
    </div>
  );
}
