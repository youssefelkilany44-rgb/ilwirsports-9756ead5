import { createFileRoute } from "@tanstack/react-router";
import { TabGuide } from "@/components/admin/TabGuide";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  listOrders,
  updateOrderStatus,
  listOrderPayments,
  updatePaymentStatus,
  listShippingRates,
  assignOrderShipping,
} from "@/lib/admin.functions";
import { Receipt, CreditCard, ChevronDown, ChevronUp, MessageCircle, Truck } from "lucide-react";

export const Route = createFileRoute("/admin/orders")({ component: OrdersPage });

const ORDER_STATUSES = [
  "pending",
  "pending_review",
  "paid",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
  "refund_requested",
  "refunded",
] as const;

const FILTERS = ["all", ...ORDER_STATUSES] as const;

const PAYMENT_STATUSES = ["pending", "succeeded", "failed", "refunded", "pending_review"] as const;

function waLink(phone?: string | null, orderId?: string) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  const text = encodeURIComponent(
    `Hi! Update on your ILWIR order #${(orderId ?? "").slice(0, 8).toUpperCase()}: `,
  );
  return `https://wa.me/${digits}?text=${text}`;
}

function money(c: number, cur = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: cur }).format(
    (c ?? 0) / 100,
  );
}

function OrdersPage() {
  const [status, setStatus] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);
  const list = useServerFn(listOrders);
  const updOrder = useServerFn(updateOrderStatus);
  const listRates = useServerFn(listShippingRates);
  const assignShip = useServerFn(assignOrderShipping);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin-orders", status],
    queryFn: () => list({ data: status === "all" ? {} : { status } }),
  });

  const { data: rates } = useQuery({
    queryKey: ["admin-shipping-rates"],
    queryFn: () => listRates(),
  });

  const orderMut = useMutation({
    mutationFn: (v: { id: string; status: string; tracking_number?: string }) =>
      updOrder({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-orders"] }),
  });

  const shipMut = useMutation({
    mutationFn: (v: { order_id: string; shipping_rate_id: string | null }) =>
      assignShip({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-orders"] }),
  });

  return (
    <div className="p-6 md:p-10">
      <TabGuide tab="orders" />
      <div className="flex items-center gap-3">
        <Receipt className="h-6 w-6 text-emerald-300" />
        <h1 className="font-display text-3xl font-bold text-emerald-50">Orders</h1>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {FILTERS.map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`rounded-full px-3 py-1.5 text-[11px] uppercase tracking-wider ${
              status === s
                ? "bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/40"
                : "bg-black/40 text-emerald-200/60 ring-1 ring-emerald-900/40"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-3">
        {isLoading && <p className="text-emerald-200/50">Loading…</p>}
        {(data ?? []).map((o: any) => (
          <div key={o.id} className="rounded-2xl border border-emerald-900/40 bg-black/40 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-display text-sm uppercase tracking-widest text-emerald-200/80">
                  Order #{o.id.slice(0, 8)} · {o.status}
                </p>
                <p className="mt-1 text-xs text-emerald-200/40">
                  {new Date(o.created_at).toLocaleString()} · {money(o.total_cents, o.currency)}
                </p>
                <p className="mt-2 text-sm text-emerald-100/80">
                  {o.shipping_name} · {o.shipping_phone}
                </p>
                <p className="text-xs text-emerald-200/50">
                  {[o.shipping_address, o.shipping_city, o.shipping_postcode, o.shipping_country]
                    .filter(Boolean)
                    .join(", ")}
                </p>
                <ul className="mt-3 space-y-1 text-xs text-emerald-100/70">
                  {(o.order_items ?? []).map((it: any) => (
                    <li key={it.id}>
                      {it.quantity}× {it.product_title}
                      {it.variant_label ? ` (${it.variant_label})` : ""} —{" "}
                      {money(it.unit_price_cents * it.quantity, o.currency)}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-emerald-200/40">
                  Subtotal {money(o.subtotal_cents, o.currency)} · Shipping{" "}
                  {money(o.shipping_cents, o.currency)}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <label className="text-[10px] uppercase tracking-widest text-emerald-200/50">
                  Fulfillment / status
                </label>
                <select
                  value={o.status}
                  onChange={(e) => orderMut.mutate({ id: o.id, status: e.target.value })}
                  disabled={orderMut.isPending}
                  className="rounded-xl border border-emerald-900/40 bg-black/60 px-3 py-1.5 text-xs text-emerald-50"
                >
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <label className="mt-1 text-[10px] uppercase tracking-widest text-emerald-200/50">
                  Shipping method
                </label>
                <select
                  value={o.shipping_rate_id ?? ""}
                  onChange={(e) =>
                    shipMut.mutate({
                      order_id: o.id,
                      shipping_rate_id: e.target.value || null,
                    })
                  }
                  disabled={shipMut.isPending}
                  className="rounded-xl border border-emerald-900/40 bg-black/60 px-3 py-1.5 text-xs text-emerald-50"
                >
                  <option value="">— none —</option>
                  {(rates ?? []).map((r: any) => (
                    <option key={r.id} value={r.id}>
                      {(r.label ?? r.region) + " — " + money(r.rate_cents, r.currency)}
                      {r.free_above_cents != null
                        ? ` (free > ${money(r.free_above_cents, r.currency)})`
                        : ""}
                    </option>
                  ))}
                </select>

                <TrackingField
                  order={o}
                  onSave={(tn) =>
                    orderMut.mutate({ id: o.id, status: o.status, tracking_number: tn })
                  }
                  pending={orderMut.isPending}
                />

                <div className="mt-1 flex items-center gap-2">
                  {waLink(o.shipping_phone, o.id) && (
                    <a
                      href={waLink(o.shipping_phone, o.id) as string}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/20"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>
                  )}
                  <button
                    onClick={() => setOpen(open === o.id ? null : o.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-100 ring-1 ring-emerald-400/30"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    Payments
                    {open === o.id ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {open === o.id && <PaymentsPanel orderId={o.id} />}
          </div>
        ))}
        {data?.length === 0 && <p className="text-emerald-200/50">No orders.</p>}
      </div>
    </div>
  );
}

function PaymentsPanel({ orderId }: { orderId: string }) {
  const list = useServerFn(listOrderPayments);
  const upd = useServerFn(updatePaymentStatus);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-order-payments", orderId],
    queryFn: () => list({ data: { order_id: orderId } }),
  });
  const mut = useMutation({
    mutationFn: (v: { id: string; status: string }) => upd({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-order-payments", orderId] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
    },
  });

  return (
    <div className="mt-4 rounded-xl border border-emerald-900/30 bg-black/40 p-4">
      {isLoading && <p className="text-xs text-emerald-200/50">Loading payments…</p>}
      {data?.length === 0 && (
        <p className="text-xs text-emerald-200/50">No payments recorded for this order.</p>
      )}
      <ul className="space-y-2">
        {(data ?? []).map((p: any) => (
          <li
            key={p.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-500/5 p-3 text-xs text-emerald-100/80"
          >
            <div>
              <p className="font-display tracking-widest text-emerald-200">
                {p.provider} · {money(p.amount_cents, p.currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-200/40">
                {p.provider_ref ?? "no ref"} · {new Date(p.created_at).toLocaleString()}
              </p>
            </div>
            <select
              value={p.status}
              onChange={(e) => mut.mutate({ id: p.id, status: e.target.value })}
              disabled={mut.isPending}
              className="rounded-lg border border-emerald-900/40 bg-black/60 px-2 py-1 text-xs text-emerald-50"
            >
              {PAYMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TrackingField({
  order,
  onSave,
  pending,
}: {
  order: any;
  onSave: (tn: string) => void;
  pending: boolean;
}) {
  const [value, setValue] = useState<string>(order.tracking_number ?? "");
  const dirty = value.trim() !== (order.tracking_number ?? "");
  return (
    <div className="mt-1 flex w-full max-w-[260px] items-center gap-2">
      <Truck className="h-3.5 w-3.5 text-emerald-300" />
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Tracking #"
        className="flex-1 rounded-xl border border-emerald-900/40 bg-black/60 px-3 py-1.5 text-xs text-emerald-50 outline-none focus:border-emerald-500/50"
      />
      <button
        onClick={() => onSave(value.trim())}
        disabled={!dirty || pending}
        className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[10px] uppercase tracking-widest text-emerald-100 ring-1 ring-emerald-400/30 disabled:opacity-40"
      >
        Save
      </button>
    </div>
  );
}
