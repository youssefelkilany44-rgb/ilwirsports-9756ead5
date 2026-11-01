import React, { useState } from "react";
import { Truck } from "lucide-react";
import { toast } from "sonner";
import { CARRIERS } from "@/lib/shipping-carriers";
import { useIsAdmin } from "@/lib/use-is-admin";
import { OrderFulfilmentRecovery } from "@/components/admin/payments/OrderFulfilmentRecovery";
import { LicenseCodeRecovery } from "@/components/admin/payments/LicenseCodeRecovery";
import { isPaidFulfillmentStatus } from "@/lib/store/order-status";

function money(c: number, cur = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: cur }).format(
    (c ?? 0) / 100,
  );
}

export function OrderActions({
  status,
  order,
  rates,
  onAction,
  pending,
  canRefund,
}: {
  status: string;
  order: any;
  rates: any[];
  onAction: (action: string, payload: any) => void;
  pending: boolean;
  canRefund: boolean;
}) {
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
  const [shippingRate, setShippingRate] = useState(order.shipping_rate_id ?? "");
  const isAdmin = useIsAdmin() === true;

  const isTerminal = status === "delivered" || status === "cancelled" || status === "refunded";

  return (
    <div className="space-y-3">
      {isAdmin && status === "paid" && (
        <OrderFulfilmentRecovery orderId={order.id} />
      )}
      {isAdmin && isPaidFulfillmentStatus(status) && (
        <LicenseCodeRecovery orderId={order.id} />
      )}
      {/* Shipping method */}
      {(status === "paid" || status === "pending" || status === "packed") && (
        <div className="flex items-center gap-2">
          <Truck className="h-3.5 w-3.5 text-emerald-300" />
          <select
            value={shippingRate}
            onChange={(e) => {
              setShippingRate(e.target.value);
              onAction("ship", {
                order_id: order.id,
                shipping_rate_id: e.target.value || null,
              });
            }}
            disabled={pending}
            className="flex-1 rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground"
          >
            <option value="">— no shipping method —</option>
            {rates.map((r: any) => (
              <option key={r.id} value={r.id}>
                {r.label ?? r.region} — {money(r.rate_cents, r.currency)}
              </option>
            ))}
          </select>
        </div>
      )}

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

          {canRefund && (status === "paid" || status === "packed" || status === "shipped") && (
            !showRefund ? (
              <ActionBtn
                color="orange"
                onClick={() => setShowRefund(true)}
                pending={pending}
              >
                Refund Order
              </ActionBtn>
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
      className={`rounded-lg px-3 py-1.5 text-[10px] uppercase tracking-widest ring-1 disabled:opacity-40 ${colors[color] ?? colors.green}`}
    >
      {children}
    </button>
  );
}
