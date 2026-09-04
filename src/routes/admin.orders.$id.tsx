import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  getOrderDetailAdmin,
  updateOrderStatus,
  addOrderNote,
  cancelOrder,
  listShippingRates,
  assignOrderShipping,
  updatePaymentStatus,
} from "@/lib/admin.functions";
import { refundOrder } from "@/lib/refund/refund-order";
import { CARRIERS, summariseShipment } from "@/lib/shipping-carriers";
import { orderPaymentMode, paymentModeBadge } from "@/lib/payment-mode";
import {
  ArrowLeft,
  Printer,
  Package,
  User,
  CreditCard,
  Truck,
  Mail,
  Clock,
  StickyNote,
  XCircle,
  CheckCircle2,
  Send,
  ExternalLink,
  MessageSquare,
  BadgeCheck,
} from "lucide-react";

export const Route = createFileRoute("/admin/orders/$id")({ component: OrderDetailPage });

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-500/20 text-yellow-300 ring-yellow-400/30",
  pending_review: "bg-amber-500/20 text-amber-300 ring-amber-400/30",
  paid: "bg-green-500/20 text-green-300 ring-green-400/30",
  packed: "bg-blue-500/20 text-blue-300 ring-blue-400/30",
  shipped: "bg-purple-500/20 text-purple-300 ring-purple-400/30",
  delivered: "bg-emerald-500/20 text-emerald-300 ring-emerald-400/30",
  cancelled: "bg-red-500/20 text-red-300 ring-red-400/30",
  refunded: "bg-orange-500/20 text-orange-300 ring-orange-400/30",
  failed: "bg-red-500/20 text-red-300 ring-red-400/30",
  abandoned: "bg-gray-500/20 text-gray-300 ring-gray-400/30",
};

const PAYMENT_STATUSES = ["pending", "succeeded", "failed", "refunded", "pending_review"] as const;

function money(c: number, cur = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: cur }).format(
    (c ?? 0) / 100,
  );
}

// Email-first customer contact (Shopify/Shopee standard). Phone is delivery-only;
// member orders use the in-app message action, guest orders get a mailto.
function mailtoLink(email?: string | null, orderId?: string) {
  if (!email) return null;
  const subject = encodeURIComponent(
    `ILWIR Order #${(orderId ?? "").slice(0, 8).toUpperCase()}`,
  );
  return `mailto:${email}?subject=${subject}`;
}

function OrderDetailPage() {
  const { id } = Route.useParams() as { id: string };
  const fetchDetail = useServerFn(getOrderDetailAdmin);
  const updOrder = useServerFn(updateOrderStatus);
  const addNote = useServerFn(addOrderNote);
  const cancelMut = useServerFn(cancelOrder);
  const listRates = useServerFn(listShippingRates);
  const assignShip = useServerFn(assignOrderShipping);
  const updPayment = useServerFn(updatePaymentStatus);
  const qc = useQueryClient();
  // Opt-in restock (Shopify-style): when cancelling/refunding, the admin decides
  // whether the units return to sellable stock. Off by default — no phantom restock.
  const [restockOnReverse, setRestockOnReverse] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-order-detail", id],
    queryFn: () => fetchDetail({ data: { order_id: id } }),
  });

  const { data: rates } = useQuery({
    queryKey: ["admin-shipping-rates"],
    queryFn: () => listRates(),
  });

  const statusMut = useMutation({
    mutationFn: (v: {
      id: string;
      status: string;
      tracking_number?: string;
      carrier?: string;
      tracking_url?: string;
    }) => updOrder({ data: v }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success(`Order marked ${String(v.status).replace("_", " ")}`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update order status"),
  });

  const noteMut = useMutation({
    mutationFn: (v: { order_id: string; body: string; is_internal: boolean }) =>
      addNote({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      toast.success("Note added");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not add note"),
  });

  const cancelMutation = useMutation({
    mutationFn: (v: { order_id: string; reason?: string; restock?: boolean }) =>
      cancelMut({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success("Order cancelled");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not cancel order"),
  });

  const shipMut = useMutation({
    mutationFn: (v: { order_id: string; shipping_rate_id: string | null }) =>
      assignShip({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      toast.success("Shipping method updated");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update shipping"),
  });

  const paymentMut = useMutation({
    mutationFn: (v: { id: string; status: string; restock?: boolean }) => updPayment({ data: v }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      toast.success(`Payment marked ${v.status}`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update payment"),
  });

  const refundFn = useServerFn(refundOrder);
  const [refundAttempt, setRefundAttempt] = useState(0);
  const refundMut = useMutation({
    mutationFn: (v: { orderId: string; reason?: string }) => {
      const nextAttempt = refundAttempt + 1;
      setRefundAttempt(nextAttempt);
      const idempotencyKey = `refund:${v.orderId}:${nextAttempt}`;
      return refundFn({
        data: {
          orderId: v.orderId,
          idempotencyKey,
          reason: v.reason,
        },
      });
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      if (res?.status === "UNVERIFIED") {
        toast.warning("Refund recorded as UNVERIFIED (provider reference missing)");
      } else {
        toast.success("Order refunded successfully");
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not refund order"),
  });

  if (isLoading) return <p className="p-10 text-muted-foreground">Loading…</p>;
  const d = data as any;
  if (!d?.order) return <p className="p-10 text-rose-300">Order not found</p>;

  const { order: o, payments, notes, timeline } = d;
  const status = o.status as string;

  return (
    <div className="px-4 pb-16 pt-6 md:px-10">
      <div className="mx-auto max-w-2xl">
        {/* Header */}
        <div className="mb-6 flex items-center gap-3">
          <Link
            to="/admin/orders"
            className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="text-xs">Orders</span>
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <Package className="h-6 w-6 text-emerald-300" />
          <h1 className="font-display text-2xl font-bold text-foreground">
            Order #{o.id.slice(0, 8).toUpperCase()}
          </h1>
          <span
            className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-wider ring-1 ${STATUS_COLORS[status] ?? "bg-gray-500/20 text-gray-300 ring-gray-400/30"}`}
          >
            {status}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {new Date(o.created_at).toLocaleString()} · {money(o.total_cents, o.currency)}
        </p>

        {/* Which HitPay mode took this money. A sandbox order that looks like a
            real one is how a store ships goods nobody paid for. */}
        {(() => {
          const badge = paymentModeBadge(orderPaymentMode(o));
          if (!badge.prominent) return null;
          return (
            <p className="mt-2 inline-flex items-center rounded-full bg-amber-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-amber-200 ring-1 ring-amber-400/30">
              {badge.label}
            </p>
          );
        })()}

        {/* Inventory Reservation Hold State (Model: product_variants.reserved + orders.reservation_expires_at) */}
        {(() => {
          if (!o.reservation_expires_at && !o.reservation_released) return null;
          const isReleased = Boolean(o.reservation_released);
          const isExpired = o.reservation_expires_at
            ? new Date(o.reservation_expires_at).getTime() <= Date.now()
            : false;
          return (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-border bg-gradient-to-r from-emerald-950/30 to-black/40 p-3 text-xs">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-300" />
                <div>
                  <span className="font-semibold text-foreground">Stock Hold: </span>
                  {isReleased ? (
                    <span className="text-zinc-400">Released (units returned to sellable stock)</span>
                  ) : isExpired ? (
                    <span className="text-rose-300">
                      Expired at {new Date(o.reservation_expires_at).toLocaleTimeString()} (pending cleanup)
                    </span>
                  ) : (
                    <span className="text-amber-200">
                      Active until {new Date(o.reservation_expires_at).toLocaleTimeString()}
                    </span>
                  )}
                </div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ring-1 ${
                  isReleased
                    ? "bg-zinc-500/15 text-zinc-400 ring-zinc-500/30"
                    : isExpired
                      ? "bg-rose-500/15 text-rose-300 ring-rose-400/30"
                      : "bg-amber-500/15 text-amber-300 ring-amber-400/30"
                }`}
              >
                {isReleased ? "Released" : isExpired ? "Expired" : "Active"}
              </span>
            </div>
          );
        })()}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            to="/admin/orders/$id/slip"
            params={{ id: o.id }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-[10px] uppercase tracking-widest text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/20"
          >
            <Printer className="h-3.5 w-3.5" />
            Packing slip
          </Link>
          {(() => {
            const shipment = summariseShipment(o);
            if (!shipment.hasShipment) return null;
            return shipment.trackingUrl ? (
              <a
                href={shipment.trackingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-[10px] uppercase tracking-widest text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/20"
              >
                <Truck className="h-3.5 w-3.5" />
                {shipment.label}
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/5 px-3 py-1.5 text-[10px] uppercase tracking-widest text-muted-foreground ring-1 ring-emerald-900/40">
                <Truck className="h-3.5 w-3.5" />
                {shipment.label}
              </span>
            );
          })()}
        </div>

        {/* Status Timeline */}
        <Section icon={<Clock className="h-4 w-4" />} title="Timeline">
          <div className="space-y-2">
            <TimelineEntry status="created" at={o.created_at} />
            {timeline.map((t: any, i: number) => (
              <TimelineEntry key={i} status={t.status} at={t.at} tracking={t.tracking_number} />
            ))}
          </div>
        </Section>

        {/* Actions */}
        <Section icon={<CheckCircle2 className="h-4 w-4" />} title="Actions">
          <OrderActions
            status={status}
            order={o}
            rates={rates ?? []}
            onAction={(action, payload) => {
              if (action === "status") statusMut.mutate(payload as any);
              else if (action === "ship") shipMut.mutate(payload as any);
              else if (action === "cancel")
                cancelMutation.mutate({ ...(payload as any), restock: restockOnReverse });
              else if (action === "refund")
                refundMut.mutate(payload as any);
            }}
            pending={statusMut.isPending || shipMut.isPending || cancelMutation.isPending || refundMut.isPending}
          />
        </Section>

        {/* Customer */}
        <Section icon={<User className="h-4 w-4" />} title="Customer">
          <div className="space-y-1 text-sm text-foreground/80">
            <p>{o.shipping_name}</p>
            <p className="text-muted-foreground">{o.shipping_phone}</p>
            {o.guest_email && (
              <p className="text-muted-foreground">{o.guest_email} (guest)</p>
            )}
            <p className="text-xs text-muted-foreground">
              {[o.shipping_address, o.shipping_city, o.shipping_postcode, o.shipping_country]
                .filter(Boolean)
                .join(", ")}
            </p>
            <div className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
              <span>Member Tier:</span>
              <span className="font-semibold uppercase text-emerald-400">
                {o.member_tier_snapshot ?? "free"}
              </span>
              {(o.member_discount_pct ?? 0) > 0 && (
                <span>({o.member_discount_pct}% discount applied)</span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {o.user_id && (
                <Link
                  to="/dm/$userId"
                  params={{ userId: o.user_id }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/25"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  In-app message
                </Link>
              )}
              {mailtoLink(o.guest_email, o.id) && (
                <a
                  href={mailtoLink(o.guest_email, o.id) as string}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/20"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email customer
                </a>
              )}
            </div>
          </div>
        </Section>

        {/* Items */}
        <Section icon={<Package className="h-4 w-4" />} title="Items">
          <ul className="space-y-2">
            {(o.order_items ?? []).map((it: any) => (
              <li
                key={it.id}
                className="flex items-center justify-between rounded-lg bg-emerald-500/5 p-3 text-sm text-foreground/80"
              >
                <span>
                  {it.quantity}× {it.product_title}
                  {it.variant_label ? ` (${it.variant_label})` : ""}
                </span>
                <span>{money(it.unit_price_cents * it.quantity, o.currency)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-1 text-xs text-muted-foreground">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{money(o.subtotal_cents, o.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span>Shipping</span>
              <span>{money(o.shipping_cents, o.currency)}</span>
            </div>
            {(o.member_discount_cents ?? 0) > 0 && (
              <div className="flex justify-between text-green-400">
                <span>Member discount ({o.member_discount_pct}%)</span>
                <span>-{money(o.member_discount_cents, o.currency)}</span>
              </div>
            )}
            {(o.reward_amount_cents ?? 0) > 0 && (
              <div className="flex justify-between text-green-400">
                <span>Reward</span>
                <span>-{money(o.reward_amount_cents, o.currency)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-border pt-1 text-sm text-foreground">
              <span className="font-display">Total</span>
              <span className="font-display">{money(o.total_cents, o.currency)}</span>
            </div>
          </div>
        </Section>

        {/* Payment */}
        <Section icon={<CreditCard className="h-4 w-4" />} title="Payment">
          {payments.length === 0 ? (
            <p className="text-xs text-muted-foreground">No payments recorded.</p>
          ) : (
            <ul className="space-y-2">
              {payments.map((p: any) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-500/5 p-3 text-xs text-foreground/80"
                >
                  <div>
                    <p className="font-display tracking-widest text-muted-foreground">
                      {p.provider} · {money(p.amount_cents, p.currency)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {(p.provider === "duitnow" && p.receipt_url ? "receipt attached" : p.provider_ref) ??
                        "no ref"}{" "}
                      · {new Date(p.created_at).toLocaleString()}
                    </p>
                    {p.receipt_url && (
                      <a
                        href={p.receipt_url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Open full DuitNow receipt"
                        className="group mt-2 inline-flex items-center gap-2 rounded-lg border border-border bg-card p-1.5 ring-1 ring-emerald-900/40 hover:ring-emerald-400/40"
                      >
                        <img
                          src={p.receipt_url}
                          alt="DuitNow payment receipt"
                          loading="lazy"
                          className="h-16 w-16 rounded-md object-cover"
                        />
                        <span className="inline-flex items-center gap-1 pr-2 text-[10px] uppercase tracking-widest text-muted-foreground group-hover:text-foreground">
                          <ExternalLink className="h-3 w-3" />
                          View proof
                        </span>
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {p.provider === "duitnow" && p.status === "pending_review" && (
                      <button
                        onClick={() => {
                          if (!p.receipt_url) {
                            toast.error("No receipt attached — verify proof before approving");
                            return;
                          }
                          paymentMut.mutate({ id: p.id, status: "succeeded" });
                          statusMut.mutate({ id: o.id, status: "paid" });
                        }}
                        disabled={paymentMut.isPending || statusMut.isPending || !p.receipt_url}
                        title={p.receipt_url ? "Approve receipt and mark order paid" : "Awaiting receipt upload"}
                        className="inline-flex items-center gap-1 rounded-lg bg-green-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-green-200 ring-1 ring-green-400/30 hover:bg-green-500/30 disabled:opacity-40"
                      >
                        <BadgeCheck className="h-3.5 w-3.5" />
                        Approve DuitNow
                      </button>
                    )}
                    <select
                      value={p.status}
                      onChange={(e) =>
                        paymentMut.mutate({
                          id: p.id,
                          status: e.target.value,
                          // Restock only travels with a refund; ignored otherwise.
                          restock: e.target.value === "refunded" ? restockOnReverse : undefined,
                        })
                      }
                      disabled={paymentMut.isPending}
                      className="rounded-lg border border-border bg-card px-2 py-1 text-xs text-foreground"
                    >
                      {PAYMENT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <label
                      className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"
                      title="Return this order's units to sellable stock. Leave off if the goods have not physically come back."
                    >
                      <input
                        type="checkbox"
                        checked={restockOnReverse}
                        onChange={(e) => setRestockOnReverse(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-border bg-card"
                      />
                      Restock items on cancel / refund
                    </label>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* Notes */}
        <Section icon={<StickyNote className="h-4 w-4" />} title="Notes">
          <OrderNotes
            notes={notes}
            onAdd={(body, isInternal) =>
              noteMut.mutate({ order_id: id, body, is_internal: isInternal })
            }
            pending={noteMut.isPending}
          />
        </Section>
      </div>
    </div>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-6 rounded-2xl border border-border bg-card p-5">
      <div className="mb-3 flex items-center gap-2 text-muted-foreground">
        {icon}
        <h2 className="font-display text-xs uppercase tracking-widest">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function TimelineEntry({
  status,
  at,
  tracking,
}: {
  status: string;
  at: string;
  tracking?: string | null;
}) {
  return (
    <div className="flex items-start gap-3 text-xs">
      <div className="mt-1 h-2 w-2 flex-shrink-0 rounded-full bg-emerald-500/60" />
      <div>
        <p className="text-foreground/80">
          {status}
          {tracking ? ` — Tracking: ${tracking}` : ""}
        </p>
        <p className="text-[11px] text-muted-foreground">{new Date(at).toLocaleString()}</p>
      </div>
    </div>
  );
}

function OrderActions({
  status,
  order,
  rates,
  onAction,
  pending,
}: {
  status: string;
  order: any;
  rates: any[];
  onAction: (action: string, payload: any) => void;
  pending: boolean;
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

  const isTerminal = status === "delivered" || status === "cancelled" || status === "refunded";

  return (
    <div className="space-y-3">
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

      {/* Fulfilment: courier, tracking number and the link the customer opens.
          A bare tracking number is not actionable — the customer cannot tell
          which courier it belongs to, so they cannot find the site to paste it
          into. The URL is pasted rather than built from a template: Malaysian
          couriers publish no stable deep-link format, and a guessed one 404s
          for someone already anxious about their parcel. */}
      {(status === "packed" || status === "paid" || status === "shipped") && (
        <div className="space-y-2 rounded-xl border border-border bg-card p-3">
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
                  // Same status: the server treats a self-transition as a legal
                  // no-op, which is how a mistyped tracking number gets fixed.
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
            <ActionBtn
              color="green"
              onClick={() => onAction("status", { id: order.id, status: "paid" })}
              pending={pending}
            >
              Confirm Payment
            </ActionBtn>
          )}
          {status === "paid" && (
            <ActionBtn
              color="blue"
              onClick={() => onAction("status", { id: order.id, status: "packed" })}
              pending={pending}
            >
              Mark Packed
            </ActionBtn>
          )}
          {status === "packed" && (
            <ActionBtn
              color="purple"
              onClick={() => {
                if (!trackingNumber.trim() && !carrier.trim()) {
                  toast.error("Add a courier or a tracking number before shipping");
                  return;
                }
                onAction("status", {
                  id: order.id,
                  status: "shipped",
                  tracking_number: trackingNumber.trim() || undefined,
                  carrier: carrier.trim() || undefined,
                  tracking_url: trackingUrl.trim() || undefined,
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
              onClick={() => onAction("status", { id: order.id, status: "delivered" })}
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

          {(status === "paid" || status === "packed" || status === "shipped") && (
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

function ActionBtn({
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

function OrderNotes({
  notes,
  onAdd,
  pending,
}: {
  notes: any[];
  onAdd: (body: string, isInternal: boolean) => void;
  pending: boolean;
}) {
  const [body, setBody] = useState("");
  const [isInternal, setIsInternal] = useState(true);

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Add a note…"
          rows={3}
          className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground outline-none focus:border-emerald-500/50"
        />
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <input
              type="checkbox"
              checked={isInternal}
              onChange={(e) => setIsInternal(e.target.checked)}
              className="rounded border-border bg-card"
            />
            Internal only
          </label>
          <button
            onClick={() => {
              if (body.trim()) {
                onAdd(body.trim(), isInternal);
                setBody("");
              }
            }}
            disabled={!body.trim() || pending}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-foreground ring-1 ring-emerald-400/30 disabled:opacity-40"
          >
            <Send className="h-3 w-3" />
            Add Note
          </button>
        </div>
      </div>

      {notes.length === 0 ? (
        <p className="text-xs text-muted-foreground">No notes yet.</p>
      ) : (
        <ul className="space-y-2">
          {notes.map((n: any) => (
            <li
              key={n.id}
              className="rounded-lg bg-emerald-500/5 p-3 text-xs text-foreground/80"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-muted-foreground">{n.author_name}</span>
                <span className="text-[10px] text-muted-foreground">
                  {new Date(n.created_at).toLocaleString()}
                  {n.is_internal && " · internal"}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
