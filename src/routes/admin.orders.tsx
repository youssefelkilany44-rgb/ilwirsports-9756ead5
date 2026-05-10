import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { listOrders, updateOrderStatus } from "@/lib/admin.functions";
import { Receipt } from "lucide-react";

export const Route = createFileRoute("/admin/orders")({ component: OrdersPage });

const STATUSES = [
  "all",
  "pending",
  "pending_review",
  "paid",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const;

const NEXT = ["pending", "pending_review", "paid", "shipped", "delivered", "cancelled", "refunded"];

function money(c: number, cur = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: cur }).format((c ?? 0) / 100);
}

function OrdersPage() {
  const [status, setStatus] = useState<string>("all");
  const list = useServerFn(listOrders);
  const upd = useServerFn(updateOrderStatus);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin-orders", status],
    queryFn: () => list({ data: status === "all" ? {} : { status } }),
  });

  const mut = useMutation({
    mutationFn: (v: { id: string; status: string }) => upd({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-orders"] }),
  });

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Receipt className="h-6 w-6 text-emerald-300" />
        <h1 className="font-display text-3xl font-bold text-emerald-50">Orders</h1>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {STATUSES.map((s) => (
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
                <select
                  value={o.status}
                  onChange={(e) => mut.mutate({ id: o.id, status: e.target.value })}
                  disabled={mut.isPending}
                  className="rounded-xl border border-emerald-900/40 bg-black/60 px-3 py-1.5 text-xs text-emerald-50"
                >
                  {NEXT.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ))}
        {data?.length === 0 && <p className="text-emerald-200/50">No orders.</p>}
      </div>
    </div>
  );
}
