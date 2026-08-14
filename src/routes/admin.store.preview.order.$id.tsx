import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getPreviewOrder } from "@/lib/store-preview.functions";
import { CheckCircle2 } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/admin/store/preview/order/$id")({
  component: OrderPage,
});

function OrderPage() {
  const { id } = Route.useParams();
  const fetch = useServerFn(getPreviewOrder);
  const { data: order, isLoading } = useQuery({
    queryKey: ["preview-order", id],
    queryFn: () => fetch({ data: { id } }),
  });

  if (isLoading) return <p className="p-10 text-emerald-200/50">Loading…</p>;
  if (!order) return <p className="p-10 text-rose-300">Order not found</p>;

  const paid = order.status === "paid";

  return (
    <div className="px-4 pb-16 pt-10 md:px-10">
      <div className="mx-auto max-w-xl">
        <div className="rounded-3xl border border-emerald-900/40 bg-gradient-to-br from-emerald-950/40 to-black p-8 text-center shadow-[0_0_60px_rgba(52,211,153,0.15)]">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/20 ring-1 ring-emerald-400/30">
            {paid ? (
              <CheckCircle2 className="h-8 w-8 text-emerald-300" />
            ) : (
              <DiamondIcon className="h-8 w-8 text-amber-300" />
            )}
          </div>
          <h1 className="mt-5 font-display text-3xl font-black text-emerald-50">
            {paid ? "Payment approved" : `Order ${order.status}`}
          </h1>
          <p className="mt-2 text-xs text-emerald-200/60">
            Sandbox order #{order.id.slice(0, 8).toUpperCase()}
          </p>
          <p className="mt-6 font-display text-3xl text-emerald-100">
            {order.currency} {(order.total_cents / 100).toFixed(2)}
          </p>
        </div>

        <div className="mt-6 rounded-2xl border border-emerald-900/40 bg-black/40 p-5">
          <h2 className="text-[11px] uppercase tracking-widest text-emerald-200/50">Items</h2>
          <div className="mt-3 space-y-2">
            {(order.preview_order_items ?? []).map((it: any) => (
              <div key={it.id} className="flex justify-between text-sm">
                <span className="text-emerald-100">
                  {it.product_title}
                  {it.variant_label ? ` · ${it.variant_label}` : ""} × {it.quantity}
                </span>
                <span className="text-emerald-200">
                  MYR {((it.unit_price_cents * it.quantity) / 100).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 border-t border-emerald-900/40 pt-3 text-xs text-emerald-200/60">
            Ship to {order.shipping_name} · {order.shipping_address}, {order.shipping_city}{" "}
            {order.shipping_postcode}
          </div>
        </div>

        <div className="mt-6 flex justify-center gap-3">
          <Link
            to={"/admin/store/preview" as any}
            className="rounded-full border border-emerald-900/40 px-5 py-2.5 text-sm text-emerald-100 hover:bg-emerald-500/10"
          >
            Back to storefront
          </Link>
          <Link
            to={"/admin/store/products" as any}
            className="rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400"
          >
            Edit products
          </Link>
        </div>
        <p className="mt-4 text-center text-[11px] text-amber-200/70">
          This was a simulated HitPay transaction. No real payment was captured.
        </p>
      </div>
    </div>
  );
}
