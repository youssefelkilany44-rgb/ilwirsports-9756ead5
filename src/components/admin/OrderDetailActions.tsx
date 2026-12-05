import React, { useState } from "react";
import { Truck } from "lucide-react";
import { toast } from "sonner";
import { CARRIERS } from "@/lib/shipping-carriers";

export function OrderActions({
  status,
  order,
  onAction,
  pending,
  canRefund,
  paymentProvider,
}: {
  status: string;
  order: any;
  rates: any[];
  onAction: (action: string, payload: any) => void;
  pending: boolean;
  canRefund: boolean;
  /** Provider of the order's captured payment. HitPay refunds are dashboard-only. */
  paymentProvider?: string | null;
}) {
  const manualRefundRail = ["duitnow", "manual"].includes(String(paymentProvider ?? "").toLowerCase());
  const [showMark, setShowMark] = useState(false);
  const [markRef, setMarkRef] = useState("");
  const [markAmount, setMarkAmount] = useState("");
  const [markNote, setMarkNote] = useState("");
  const [trackingNumber, setTrackingNumber] = useState(order.tracking_number ?? "");
  const [carrier, setCarrier] = useState(order.carrier ?? "");
  const [trackingUrl, setTrackingUrl] = useState(order.tracking_url ?? "");
  const shipmentDirty =
    trackingNumber.trim() !== (order.tracking_number ?? "") ||
    carrier.trim() !== (order.carrier ?? "") ||
    trackingUrl.trim() !== (order.tracking_url ?? "");
  const [cancelReason, setCancelReason] = useState("");
  const [showCancel, setShowCancel] = useState(false);
  const [showRefund, setShowRefund] = useState(false);
  const [refundReason, setRefundReason] = useState("");

  const isTerminal = status === "delivered" || status === "cancelled" || status === "refunded";

  return (
    <div className="space-y-3">
      {/* Fulfilment: courier, tracking number and the link the customer opens. */}
      {(status === "packed" || status === "paid" || status === "shipped") && (
        <div id="order-fulfilment-card" className="space-y-2 rounded-xl border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Truck className="h-3.5 w-3.5 text-emerald-300" />
            <span className="font-display text-[10px] uppercase tracking-widest">Fulfilment</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={carrier}
              onChange={(e) => setCarrier(e.target.value)}
              className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground"
            >
              <option value="">— courier —</option>
              {CARRIERS.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              placeholder="Tracking number"
              className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground outline-none focus:border-emerald-500/50"
            />
          </div>
          <input
            value={trackingUrl}
            onChange={(e) => setTrackingUrl(e.target.value)}
            placeholder="Tracking link (paste from the courier's site)"
            className="w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground outline-none focus:border-emerald-500/50"
          />
          {shipmentDirty && (
            <button
              onClick={() =>
                onAction("status", {
                  id: order.id,
                  status,
                  tracking_number: trackingNumber.trim(),
                  carrier: carrier.trim(),
                  tracking_url: trackingUrl.trim(),
                })
              }
              disabled={pending}
              className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-foreground ring-1 ring-emerald-400/30 disabled:opacity-40"
            >
              Save fulfilment
            </button>
          )}
        </div>
      )}

      {/* Action buttons */}
      {!isTerminal && (
        <div className="flex flex-wrap gap-2">
          {status === "pending" && (
            <span className="text-xs text-muted-foreground">Waiting for verified payment.</span>
          )}
          {status === "paid" && (
            <ActionBtn
              color="blue"
              onClick={() => onAction("status", { id: order.id, status: "packed", from_status: status })}
              pending={pending}
            >
              Mark Packed
            </ActionBtn>
          )}
          {status === "packed" && (
            <ActionBtn
              color="purple"
              onClick={() => {
                if (!trackingNumber.trim() || !carrier.trim()) {
                  toast.error("Add both a courier and tracking number before shipping");
                  return;
                }
                const cleanCarrier = carrier.trim();
                const cleanNum = trackingNumber.trim();
                let url = trackingUrl.trim();
                if (!url && (cleanCarrier.toLowerCase().includes("j&t") || cleanCarrier.toLowerCase().includes("jnt"))) {
                  url = `https://www.jtexpress.my/tracking/${encodeURIComponent(cleanNum)}`;
                }
                onAction("status", {
                  id: order.id,
                  status: "shipped",
                  from_status: status,
                  tracking_number: cleanNum,
                  carrier: cleanCarrier,
                  tracking_url: url || undefined,
                });
              }}
              pending={pending}
            >
              Mark Shipped
            </ActionBtn>
          )}
          {status === "shipped" && (
            <ActionBtn
              color="emerald"
              onClick={() => onAction("status", { id: order.id, status: "delivered", from_status: status })}
              pending={pending}
            >
              Mark Delivered
            </ActionBtn>
          )}

          {!showCancel ? (
            <ActionBtn
              color="red"
              onClick={() => setShowCancel(true)}
              pending={pending}
            >
              Cancel Order
            </ActionBtn>
          ) : (
            <div className="w-full space-y-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
              <p className="text-xs text-red-300">Cancel this order?</p>
              <input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason (optional)"
                className="w-full rounded-lg border border-red-500/30 bg-card px-3 py-1.5 text-xs text-foreground outline-none"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    onAction("cancel", {
                      order_id: order.id,
                      reason: cancelReason.trim() || undefined,
                    });
                    setShowCancel(false);
                    setCancelReason("");
                  }}
                  disabled={pending}
                  className="rounded-lg bg-red-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-red-200 ring-1 ring-red-400/30 disabled:opacity-40"
                >
                  Confirm Cancel
                </button>
                <button
                  onClick={() => {
                    setShowCancel(false);
                    setCancelReason("");
                  }}
                  className="rounded-lg bg-emerald-500/10 px-3 py-1.5 text-[10px] uppercase tracking-widest text-muted-foreground ring-1 ring-emerald-400/30"
                >
                  Keep Order
                </button>
              </div>
            </div>
          )}

          {canRefund &&
            !manualRefundRail &&
            (status === "paid" || status === "packed" || status === "shipped" || status === "delivered" || status === "refund_requested") && (
            <div className="w-full space-y-2 rounded-lg border border-orange-500/30 bg-orange-500/10 p-3">
              <p className="text-xs text-orange-200">
                Refunds are issued in the HitPay dashboard, not here. Issue the refund there, then record it below.
              </p>
              {!showMark ? (
                <div className="flex flex-wrap gap-2">
                  <ActionBtn color="orange" onClick={() => setShowMark(true)} pending={pending}>
                    Mark as refunded
                  </ActionBtn>
                  {status === "refund_requested" && (
                    <ActionBtn
                      color="emerald"
                      onClick={() => {
                        const restoredStatus = order.delivered_at
                          ? "delivered"
                          : order.shipped_at || order.tracking_number
                            ? "shipped"
                            : order.packed_at
                              ? "packed"
                              : "paid";
                        onAction("status", { id: order.id, status: restoredStatus, from_status: "refund_requested" });
                      }}
                      pending={pending}
                    >
                      Decline Refund Request
                    </ActionBtn>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <input
                    value={markRef}
                    onChange={(e) => setMarkRef(e.target.value)}
                    placeholder="HitPay refund reference (required)"
                    aria-label="HitPay refund reference"
                    className="w-full rounded-lg border border-orange-500/30 bg-card px-3 py-1.5 text-xs text-foreground outline-none"
                  />
                  <input
                    value={markAmount}
                    onChange={(e) => setMarkAmount(e.target.value)}
                    placeholder="Amount refunded (leave blank for the full remaining amount)"
                    aria-label="Amount refunded"
                    inputMode="decimal"
                    className="w-full rounded-lg border border-orange-500/30 bg-card px-3 py-1.5 text-xs text-foreground outline-none"
                  />
                  <input
                    value={markNote}
                    onChange={(e) => setMarkNote(e.target.value)}
                    placeholder="Note (optional)"
                    className="w-full rounded-lg border border-orange-500/30 bg-card px-3 py-1.5 text-xs text-foreground outline-none"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Records: &quot;refund issued in HitPay dashboard&quot;. This does not move money.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        const ref = markRef.trim();
                        if (ref.length < 3) {
                          toast.error("Enter the HitPay refund reference from the dashboard.");
                          return;
                        }
                        let amountCents: number | undefined;
                        if (markAmount.trim()) {
                          const n = Number(markAmount.replace(/,/g, ""));
                          if (!Number.isFinite(n) || n <= 0) {
                            toast.error("Enter the refunded amount as a positive number, or leave it blank.");
                            return;
                          }
                          amountCents = Math.round(n * 100);
                        }
                        onAction("record_refund", {
                          orderId: order.id,
                          providerRef: ref,
                          amountCents,
                          note: markNote.trim() || undefined,
                        });
                        setShowMark(false);
                        setMarkRef("");
                        setMarkAmount("");
                        setMarkNote("");
                      }}
                      disabled={pending}
                      className="rounded-lg bg-orange-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-orange-200 ring-1 ring-orange-400/30 disabled:opacity-40"
                    >
                      Confirm: refunded in HitPay
                    </button>
                    <button
                      onClick={() => setShowMark(false)}
                      className="rounded-lg bg-emerald-500/10 px-3 py-1.5 text-[10px] uppercase tracking-widest text-muted-foreground ring-1 ring-emerald-400/30"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {canRefund &&
            manualRefundRail &&
            order.payment_mode !== "sandbox" &&
            (status === "paid" || status === "packed" || status === "shipped" || status === "delivered" || status === "refund_requested") && (
            !showRefund ? (
              <div className="flex flex-wrap gap-2">
                <ActionBtn
                  color="orange"
                  onClick={() => setShowRefund(true)}
                  pending={pending}
                >
                  {status === "refund_requested" ? "Approve & Issue Refund" : "Refund Order"}
                </ActionBtn>
                {status === "refund_requested" && (
                  <ActionBtn
                    color="emerald"
                    onClick={() => {
                      const restoredStatus = order.delivered_at
                        ? "delivered"
                        : order.shipped_at || order.tracking_number
                          ? "shipped"
                          : order.packed_at
                            ? "packed"
                            : "paid";
                      onAction("status", {
                        id: order.id,
                        status: restoredStatus,
                        from_status: "refund_requested",
                      });
                    }}
                    pending={pending}
                  >
                    Decline Refund Request
                  </ActionBtn>
                )}
              </div>
            ) : (
              <div className="w-full space-y-2 rounded-lg border border-orange-500/30 bg-orange-500/10 p-3">
                <p className="text-xs text-orange-300">Issue refund for this order?</p>
                <input
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Refund reason (optional)"
                  className="w-full rounded-lg border border-orange-500/30 bg-card px-3 py-1.5 text-xs text-foreground outline-none"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      onAction("refund", {
                        orderId: order.id,
                        reason: refundReason.trim() || undefined,
                      });
                      setShowRefund(false);
                      setRefundReason("");
                    }}
                    disabled={pending}
                    className="rounded-lg bg-orange-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-orange-200 ring-1 ring-orange-400/30 disabled:opacity-40"
                  >
                    Confirm Refund
                  </button>
                  <button
                    onClick={() => {
                      setShowRefund(false);
                      setRefundReason("");
                    }}
                    className="rounded-lg bg-emerald-500/10 px-3 py-1.5 text-[10px] uppercase tracking-widest text-muted-foreground ring-1 ring-emerald-400/30"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {isTerminal && (
        <p className="text-xs text-muted-foreground">
          This order is {status}. No further actions available.
        </p>
      )}
    </div>
  );
}

export function ActionBtn({
  color,
  onClick,
  disabled,
  pending,
  children,
}: {
  color: string;
  onClick: () => void;
  disabled?: boolean;
  pending: boolean;
  children: React.ReactNode;
}) {
  const colors: Record<string, string> = {
    green: "bg-green-500/20 text-green-200 ring-green-400/30 hover:bg-green-500/30",
    blue: "bg-blue-500/20 text-blue-200 ring-blue-400/30 hover:bg-blue-500/30",
    purple: "bg-purple-500/20 text-purple-200 ring-purple-400/30 hover:bg-purple-500/30",
    emerald: "bg-emerald-500/20 text-muted-foreground ring-emerald-400/30 hover:bg-emerald-500/30",
    red: "bg-red-500/20 text-red-200 ring-red-400/30 hover:bg-red-500/30",
    orange: "bg-orange-500/20 text-orange-200 ring-orange-400/30 hover:bg-orange-500/30",
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled || pending}
      className={`min-h-11 rounded-lg px-3 py-2 text-xs font-semibold ring-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-40 ${colors[color] ?? colors.green}`}
    >
      {children}
    </button>
  );
}
