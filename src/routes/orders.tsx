import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getMyOrders } from "@/lib/orders.functions";
import { withAuthFallbackArray } from "@/lib/query-client";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { OrderListSkeleton } from "@/components/orders/OrderListSkeleton";

export const Route = createFileRoute("/orders")({
  head: () => ({ meta: [{ title: "My Orders — ILWIR" }] }),
  component: OrdersPage,
});

function fmt(cents: number, c = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: c }).format(cents / 100);
}

const STATUS_COLOR: Record<string, string> = {
  pending: "text-mist",
  pending_review: "text-amber-400",
  paid: "text-emerald-400",
  packed: "text-emerald-400",
  shipped: "text-emerald-400",
  delivered: "text-emerald-400",
  cancelled: "text-rose-400",
};

function OrdersPage() {
  const fn = useServerFn(getMyOrders);
  const lapsed = useIsAuthLapsed();
  const { data, isLoading } = useQuery({
    queryKey: ["my-orders"],
    queryFn: withAuthFallbackArray<any>(() => fn() as any),
  });

  if (isLoading) return <OrderListSkeleton />;
  const orders = data ?? [];

  return (
    <div className="mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]">
      <h1 className="font-display text-3xl font-bold text-pearl">My orders</h1>
      {lapsed && orders.length === 0 ? (
        <AuthLapseEmpty />
      ) : orders.length === 0 ? (
        <p className="mt-6 text-mist">You don't have any orders yet.</p>
      ) : (
        <div className="mt-5 space-y-3">
          {orders.map((o) => (
            <div key={o.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <p className="font-mono text-xs text-mist">{o.id.slice(0, 8)}</p>
                <p className={`text-[11px] font-bold uppercase tracking-[0.2em] ${STATUS_COLOR[o.status] ?? "text-mist"}`}>
                  {o.status.replace("_", " ")}
                </p>
              </div>
              <ul className="mt-2 space-y-1 text-sm text-pearl">
                {(o.order_items ?? []).map((it: any) => (
                  <li key={it.id} className="flex justify-between">
                    <span>
                      {it.quantity} × {it.product_title}
                      {it.variant_label ? ` · ${it.variant_label}` : ""}
                    </span>
                    <span className="text-mist">{fmt(it.unit_price_cents * it.quantity)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex justify-between border-t border-border pt-2">
                <span className="text-xs text-mist">Total</span>
                <span className="font-bold text-pearl">{fmt(o.total_cents, o.currency)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
