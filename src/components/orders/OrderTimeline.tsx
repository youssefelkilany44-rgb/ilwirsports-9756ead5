import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getMyOrderTimeline } from "@/lib/admin.functions";
import { useI18n } from "@/lib/i18n";

// Status -> i18n key. Parcel statuses reuse the shared orders.track.* keys.
const LABEL_KEYS: Record<string, string> = {
  created: "ord.timeline.orderPlaced",
  pending: "ord.timeline.pendingPayment",
  pending_review: "ord.timeline.receiptUnderReview",
  paid: "ord.timeline.paymentConfirmed",
  packed: "orders.track.packed",
  shipped: "orders.track.shipped",
  delivered: "orders.track.delivered",
  cancelled: "orders.track.cancelled",
  refund_requested: "orders.track.refundRequested",
  refunded: "orders.track.refunded",
};

/** Steps that only exist for a parcel. A digital or unlock order never reaches them. */
const PARCEL_STATUSES = new Set(["packed", "shipped", "delivered"]);

type TimelineEvent = { status: string; at: string; tracking_number?: string | null };

/**
 * What the timeline may say for this order. A digital-only order (`parcel` false)
 * shows no packed / shipped / delivered step and no tracking number, even if a
 * stray value sits on the row. Mixed and parcel orders keep every event.
 */
export function visibleTimelineEvents<T extends TimelineEvent>(
  events: readonly T[],
  parcel: boolean,
): T[] {
  if (parcel) return [...events];
  return events
    .filter((event) => !PARCEL_STATUSES.has(event.status))
    .map((event) => ({ ...event, tracking_number: null }));
}

function fmtTime(s: string) {
  try {
    return new Date(s).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return s;
  }
}

export function OrderTimeline({ orderId, parcel = true }: { orderId: string; parcel?: boolean }) {
  const { t } = useI18n();
  const fn = useServerFn(getMyOrderTimeline);
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["order-timeline", orderId],
    queryFn: () => fn({ data: { order_id: orderId } }),
    staleTime: 30_000,
  });

  if (isLoading) {
    return <p className="mt-2 text-[11px] text-mist">Loading status…</p>;
  }
  if (isError) {
    return (
      <div role="alert" className="mt-3 rounded-lg border border-rose-500/30 p-3 text-xs text-mist">
        Couldn't load this order's event history. Current status above is still available.
        <button
          type="button"
          disabled={isFetching}
          onClick={() => void refetch()}
          className="ml-2 inline-flex min-h-11 items-center rounded-lg border border-border px-3 font-semibold text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
        >
          Retry history
        </button>
      </div>
    );
  }
  const events = visibleTimelineEvents(data?.events ?? [], parcel);
  if (events.length === 0) return null;

  return (
    <ol className="mt-3 space-y-1.5 border-t border-border pt-3">
      {events.map((e, i) => {
        const last = i === events.length - 1;
        return (
          <li key={`${e.status}-${e.at}-${i}`} className="flex items-start gap-2 text-xs">
            <span
              className={`mt-1 inline-block h-1.5 w-1.5 rounded-full ${
                last ? "bg-emerald-400" : "bg-mist/50"
              }`}
              aria-hidden
            />
            <div className="flex-1">
              <p className={last ? "font-semibold text-pearl" : "text-pearl/80"}>
                {LABEL_KEYS[e.status] ? t(LABEL_KEYS[e.status]) : e.status}
                {e.tracking_number ? (
                  <span className="ml-2 font-mono text-[11px] text-emerald-300">
                    {e.tracking_number}
                  </span>
                ) : null}
              </p>
              <p className="text-[10px] text-mist">{fmtTime(e.at)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
