/**
 * R162: Customer-parity horizontal status progress track for /admin/orders cards.
 *
 * Selects honest step tracks per verified order kind:
 *  - physical: Placed → Pay/Paid → Packed → Shipped → Delivered
 *  - digital:  Placed → Paid → Access Granted
 *  - xp:       Placed → Paid → Boost Active
 *  - competition: Placed → Paid → Entry Confirmed
 *  - mixed / competition_mixed: Placed → Paid → Line Review → Fulfilled
 *  - external: Placed → External Checkout
 *  - Terminal/exception statuses (cancelled, refunded, refund_requested, failed, abandoned):
 *    renders a clear semantic status banner strip instead of misleading progress dots.
 */
import { Check, Lock, AlertTriangle, RotateCcw, XCircle } from "lucide-react";
import type { MerchantOrderPresentation } from "@/lib/store/merchant-order-presentation";

export interface AdminOrderStatusTrackProps {
  status: string;
  kind: MerchantOrderPresentation;
  paymentMode?: string | null;
  productionLocked?: boolean;
  isFree?: boolean;
}

const TERMINAL_STATUSES = new Set([
  "cancelled",
  "refunded",
  "refund_requested",
  "failed",
  "abandoned",
]);

function stepsForKind(kind: MerchantOrderPresentation, isFree: boolean): { key: string; label: string }[] {
  if (kind === "physical") {
    return [
      { key: "placed", label: "Placed" },
      { key: "paid", label: isFree ? "Claimed" : "Paid" },
      { key: "packed", label: "Packed" },
      { key: "shipped", label: "Shipped" },
      { key: "delivered", label: "Delivered" },
    ];
  }
  if (kind === "digital") {
    return [
      { key: "placed", label: "Placed" },
      { key: "paid", label: isFree ? "Claimed" : "Paid" },
      { key: "fulfilled", label: "Access Granted" },
    ];
  }
  if (kind === "xp") {
    return [
      { key: "placed", label: "Placed" },
      { key: "paid", label: "Paid" },
      { key: "fulfilled", label: "Boost Active" },
    ];
  }
  if (kind === "competition") {
    return [
      { key: "placed", label: "Placed" },
      { key: "paid", label: "Paid" },
      { key: "fulfilled", label: "Entry Confirmed" },
    ];
  }
  if (kind === "mixed_products" || kind === "competition_mixed") {
    return [
      { key: "placed", label: "Placed" },
      { key: "paid", label: "Paid" },
      { key: "review", label: "Line Review" },
      { key: "fulfilled", label: "Fulfilled" },
    ];
  }
  if (kind === "external_link") {
    return [
      { key: "placed", label: "Placed" },
      { key: "external", label: "External Link" },
    ];
  }
  return [
    { key: "placed", label: "Placed" },
    { key: "paid", label: "Paid" },
    { key: "fulfilled", label: "Completed" },
  ];
}

function activeIndexFor(status: string, kind: MerchantOrderPresentation): number {
  if (status === "pending" || status === "pending_review") return 0;
  if (kind === "physical") {
    if (status === "paid") return 1;
    if (status === "packed") return 2;
    if (status === "shipped") return 3;
    if (status === "delivered") return 4;
    return 0;
  }
  if (kind === "mixed_products" || kind === "competition_mixed") {
    if (status === "paid") return 2;
    if (status === "packed" || status === "shipped" || status === "delivered") return 3;
    return 0;
  }
  if (kind === "external_link") {
    return 1;
  }
  // digital / xp / competition / membership
  if (status === "paid" || status === "packed" || status === "shipped" || status === "delivered") {
    return 2;
  }
  return 0;
}

export function AdminOrderStatusTrack({
  status,
  kind,
  paymentMode,
  productionLocked,
  isFree = false,
}: AdminOrderStatusTrackProps) {
  if (TERMINAL_STATUSES.has(status)) {
    const isRefundReq = status === "refund_requested";
    const isRefunded = status === "refunded";
    return (
      <div
        data-testid="admin-order-terminal-banner"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
          isRefundReq
            ? "border-[var(--banner-warning-border)] bg-[var(--banner-warning-bg)] text-[var(--banner-warning-fg)]"
            : isRefunded
              ? "border-purple-400/40 bg-purple-500/15 text-purple-200"
              : "border-[var(--banner-danger-border)] bg-[var(--banner-danger-bg)] text-[var(--banner-danger-fg)]"
        }`}
      >
        <span className="inline-flex items-center gap-2">
          {isRefundReq ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          ) : isRefunded ? (
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <XCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>
            {status === "refund_requested"
              ? "Refund requested — review and approve or decline"
              : status === "refunded"
                ? "Order refunded — settlement closed"
                : status === "cancelled"
                  ? "Order cancelled — no further fulfilment"
                  : status === "failed"
                    ? "Payment failed — awaiting customer retry or cancellation"
                    : "Order abandoned — reservation expired"}
          </span>
        </span>
      </div>
    );
  }

  const steps = stepsForKind(kind, isFree);
  const currentIdx = activeIndexFor(status, kind);

  return (
    <div
      data-testid="admin-order-status-track"
      className="rounded-xl border border-border/70 bg-background/50 px-3.5 py-3"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-muted-foreground">
        <span>
          {status === "pending_review"
            ? "Awaiting manual payment review"
            : status === "pending"
              ? "Awaiting payment settlement"
              : `${steps[currentIdx]?.label ?? status}`}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {productionLocked && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              <Lock className="h-2.5 w-2.5" /> Production Locked
            </span>
          )}
          {paymentMode === "sandbox" && (
            <span
              data-testid="sandbox-fulfilment-locked-badge"
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200"
            >
              <Lock className="h-2.5 w-2.5" /> Test Order · Fulfilment Locked
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-1">
        {steps.map((step, idx) => {
          const isPast = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <div key={step.key} className="relative flex flex-1 flex-col items-center text-center">
              {idx > 0 && (
                <div
                  className="absolute left-0 right-1/2 top-2.5 h-0.5 -translate-y-1/2"
                  style={{
                    backgroundColor:
                      isPast || isCurrent ? "var(--track-complete)" : "var(--track-pending)",
                  }}
                />
              )}
              {idx < steps.length - 1 && (
                <div
                  className="absolute left-1/2 right-0 top-2.5 h-0.5 -translate-y-1/2"
                  style={{
                    backgroundColor: isPast ? "var(--track-complete)" : "var(--track-pending)",
                  }}
                />
              )}
              <div
                className={`relative z-10 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                  isCurrent
                    ? "bg-emerald-500 text-black ring-2 ring-emerald-400/40"
                    : isPast
                      ? "bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/50"
                      : "bg-card text-muted-foreground ring-1 ring-border"
                }`}
              >
                {isPast ? <Check className="h-3 w-3" /> : idx + 1}
              </div>
              <span
                className={`mt-1.5 text-[10px] leading-tight ${
                  isCurrent
                    ? "font-semibold text-foreground"
                    : isPast
                      ? "text-foreground/75"
                      : "text-muted-foreground/70"
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
