import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, AlertCircle, XCircle } from "lucide-react";
import { getOrderReceiptStatus } from "@/lib/payment-debug.functions";

const STATUS_TONE: Record<string, { Icon: any; cls: string; label: string }> = {
  succeeded: { Icon: CheckCircle2, cls: "text-emerald-400", label: "Payment received" },
  paid: { Icon: CheckCircle2, cls: "text-emerald-400", label: "Order paid" },
  pending: { Icon: Clock, cls: "text-amber-400", label: "Awaiting payment" },
  pending_review: { Icon: Clock, cls: "text-amber-400", label: "Receipt under review" },
  failed: { Icon: XCircle, cls: "text-rose-400", label: "Payment failed" },
  cancelled: { Icon: XCircle, cls: "text-rose-400", label: "Cancelled" },
};

export function ReceiptStatusIndicator({ orderId }: { orderId: string }) {
  const fn = useServerFn(getOrderReceiptStatus);
  const { data, isLoading } = useQuery({
    queryKey: ["order-receipt-status", orderId],
    queryFn: () => fn({ data: { order_id: orderId } }),
    refetchInterval: 6000,
    enabled: !!orderId,
  });

  if (isLoading || !data) {
    return (
      <div className="rounded-2xl border border-border bg-card p-4 text-sm text-mist">
        Checking payment status…
      </div>
    );
  }

  const key = data.payment_status ?? data.order_status ?? "pending";
  const tone = STATUS_TONE[key] ?? {
    Icon: AlertCircle,
    cls: "text-mist",
    label: String(key),
  };
  const { Icon } = tone;

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        <Icon className={`h-5 w-5 ${tone.cls}`} />
        <div className="flex-1">
          <p className={`text-sm font-semibold ${tone.cls}`}>{tone.label}</p>
          <p className="text-xs text-mist">
            Receipt reference:{" "}
            <span className="font-mono text-pearl">{data.receipt_reference.slice(0, 8)}</span>
            {data.payment_provider ? ` · via ${data.payment_provider}` : null}
          </p>
        </div>
      </div>
    </div>
  );
}
