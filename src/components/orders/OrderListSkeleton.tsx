/**
 * OrderListSkeleton — shimmer placeholder matching the /orders list layout
 * so the page stays stable while orders are fetched. Honours
 * prefers-reduced-motion via the shared <Shimmer /> component.
 */
import { Shimmer } from "@/components/ui/Shimmer";

function OrderCardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div
      aria-hidden
      className="relative overflow-hidden rounded-2xl border border-border bg-card p-4"
      data-order-card-skeleton
    >
      <Shimmer delay={delay} />
      <div className="flex items-center justify-between">
        <div className="h-3 w-20 rounded-full bg-muted/70" />
        <div className="h-2.5 w-16 rounded-full bg-muted/50" />
      </div>
      <div className="mt-3 space-y-2">
        <div className="h-3 w-3/4 rounded-full bg-muted/60" />
        <div className="h-3 w-2/3 rounded-full bg-muted/50" />
      </div>
      <div className="mt-3 flex justify-between border-t border-border pt-2">
        <div className="h-2.5 w-10 rounded-full bg-muted/50" />
        <div className="h-3 w-16 rounded-full bg-muted/70" />
      </div>
    </div>
  );
}

export function OrderListSkeleton() {
  return (
    <div
      className="mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]"
      data-order-list-skeleton
      data-testid="orders-loading"
      role="status"
      aria-busy="true"
      aria-label="Loading orders"
    >
      <div className="relative h-8 w-40 overflow-hidden rounded-full bg-muted/60">
        <Shimmer />
      </div>
      <div className="mt-5 space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <OrderCardSkeleton key={i} delay={i * 0.1} />
        ))}
      </div>
    </div>
  );
}
