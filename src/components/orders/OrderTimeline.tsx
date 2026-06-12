import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getMyOrderTimeline } from "@/lib/admin.functions";

const LABELS: Record<string, string> = {
  created: "Order placed",
  pending: "Pending payment",
  pending_review: "Receipt under review",
  paid: "Payment confirmed",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refund_requested: "Refund requested",
  refunded: "Refunded",
};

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

export function OrderTimeline({ orderId }: { orderId: string }) {
  const fn = useServerFn(getMyOrderTimeline);
  const { data, isLoading } = useQuery({
    queryKey: ["order-timeline", orderId],
    queryFn: () => fn({ data: { order_id: orderId } }),
    staleTime: 30_000,
  });

  if (isLoading) {
    return <p className="mt-2 text-[11px] text-mist">Loading status…</p>;
  }
  const events = data?.events ?? [];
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
                {LABELS[e.status] ?? e.status}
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
