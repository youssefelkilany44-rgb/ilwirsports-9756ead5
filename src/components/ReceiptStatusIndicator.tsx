import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, AlertCircle, XCircle } from "lucide-react";
import { getOrderReceiptStatus } from "@/lib/payment-debug.functions";
import {useAuth} from "@/lib/auth";
import {useIsAuthLapsed} from "@/lib/auth-lapse";
import {authBoot} from "@/lib/auth-boot";
import {customerReadKey,readForCustomer} from "@/lib/store/customer-read-scope";
import { rejectionCustomerSentence } from "@/lib/store/payment-rejection-reasons";

const STATUS_TONE: Record<string, { Icon: any; cls: string; label: string }> = {
  succeeded: { Icon: CheckCircle2, cls: "text-emerald-400", label: "Payment received" },
  paid: { Icon: CheckCircle2, cls: "text-emerald-400", label: "Order paid" },
  pending: { Icon: Clock, cls: "text-amber-400", label: "Awaiting payment" },
  pending_review: { Icon: Clock, cls: "text-amber-400", label: "Receipt under review" },
  failed: { Icon: XCircle, cls: "text-rose-400", label: "Payment failed" },
  cancelled: { Icon: XCircle, cls: "text-rose-400", label: "Cancelled" },
};

/** /orders renders one indicator per pending row — keep the per-row poll slow. */
export const RECEIPT_POLL_MS = 30_000;

/** Statuses the webhook never moves out of — polling them again is pure DB load. */
const TERMINAL_RECEIPT_STATUSES = new Set(["succeeded", "paid", "failed", "cancelled", "refunded"]);

export function receiptStatusKey(data: { payment_status?: string | null; order_status?: string | null } | undefined) {
  return data?.payment_status ?? data?.order_status ?? "pending";
}

export function receiptPollInterval(
  data: { payment_status?: string | null; order_status?: string | null } | undefined,
): number | false {
  if (data && TERMINAL_RECEIPT_STATUSES.has(receiptStatusKey(data))) return false;
  return RECEIPT_POLL_MS;
}

export function ReceiptStatusIndicator({ orderId }: { orderId: string }) {
  const fn = useServerFn(getOrderReceiptStatus);
  const qc = useQueryClient();
  const {user,authConfirmed,actorRevision}=useAuth();
  const lapsed=useIsAuthLapsed();
  const actor=authConfirmed&&!lapsed?user?.id??null:null;
  const queryKey=customerReadKey("purchase-receipt",actor,actorRevision,orderId);
  // Orders and the signed-in confirmation page own one account change signal.
  // Share the confirmation query rather than periodically polling every card.
  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn:({signal})=>readForCustomer({actor,revision:actorRevision,signal,current:()=>authBoot.getState(),read:transport=>fn({data:{order_id:orderId},...transport})}),
    refetchInterval: false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus:"always",refetchOnReconnect:"always",
    enabled:!!orderId&&!!actor,meta:{errorHandledLocally:true},
  });

  if (!actor) return null;
  if (isError && !data) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-border bg-card p-4 text-sm"
      >
        <div className="flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-rose-400" />
          <p className="flex-1 text-rose-300">
            Could not check payment status right now.
          </p>
          <button
            type="button"
            onClick={() =>
              qc.invalidateQueries({
                queryKey,
              })
            }
            className="rounded-md border border-white/15 px-3 py-1.5 text-xs font-bold uppercase tracking-wide hover:bg-white/10"
          >
            Retry
          </button>
        </div>
        <p className="mt-2 text-xs text-mist">
          Your order is safe — check it later from your order history.
        </p>
      </div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="rounded-2xl border border-border bg-card p-4 text-sm text-mist">
        Checking payment status…
      </div>
    );
  }

  const key = receiptStatusKey(data);
  const tone = STATUS_TONE[key] ?? {
    Icon: AlertCircle,
    cls: "text-mist",
    label: String(key),
  };
  const { Icon } = tone;
  const label = data.total_cents === 0 && (key === "paid" || key === "succeeded") ? "Free order confirmed" : tone.label;
  // D-04: an auth-lapsed read resolves to a fallback without receipt_reference;
  // never let a missing field crash the receipt into the error boundary.
  const shortRef = String(data.receipt_reference ?? orderId ?? "").slice(0, 8);
  // Honest first-sale copy: pending never claims "Paid"; failed always offers
  // a direct retry action plus a support reference. Webhook owns the paid flip.
  const isPending = key === "pending" || key === "pending_review";
  const isFailed = key === "failed";
  // Why the host refused it, in words the customer can act on. Null for every
  // payment that was not refused through the manual-review queue.
  const rejection = (data as any)?.rejection ?? null;
  const rejectionLine = isFailed
    ? rejectionCustomerSentence(rejection?.reason_code ?? null, rejection?.customer_note ?? null)
    : null;

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        <Icon className={`h-5 w-5 ${tone.cls}`} />
        <div className="flex-1">
          <p className={`text-sm font-semibold ${tone.cls}`}>{label}</p>
          <p className="text-xs text-mist">
            Receipt reference:{" "}
            <span className="font-mono text-pearl">{shortRef}</span>
            {data.payment_provider ? ` · via ${data.payment_provider}` : null}
          </p>
        </div>
      </div>
      {isPending && (
        <p className="mt-2 text-xs leading-relaxed text-amber-200/80">
          {key === "pending_review"
            ? "Your receipt is awaiting review. Please do not submit another payment while it is being checked."
            : data.payment_provider && data.provider_ref
              ? "Your payment has not been confirmed yet. Check its status before paying again."
              : "Your order is awaiting payment."}
        </p>
      )}
      {isFailed && (
        <div className="mt-3 space-y-2">
          {rejectionLine && (
            <p className="text-xs leading-relaxed text-rose-200/90">{rejectionLine}</p>
          )}
          <p className="text-xs leading-relaxed text-rose-200/90">
            Payment could not be completed. You can retry payment or contact support with
            reference {shortRef}.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                qc.invalidateQueries({
                  queryKey,
                })
              }
              className="rounded-md border border-white/15 px-3 py-1.5 text-xs font-bold uppercase tracking-wide hover:bg-white/10"
            >
              Retry
            </button>
            <a
              href="/settings/support/contact"
              className="rounded-md border border-white/15 px-3 py-1.5 text-xs font-bold uppercase tracking-wide hover:bg-white/10"
            >
              Contact support
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
