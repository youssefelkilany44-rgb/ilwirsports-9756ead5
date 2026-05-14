import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getPreviewCart,
  updatePreviewCartItem,
  clearPreviewCart,
} from "@/lib/store-preview.functions";
import { ShoppingBag, Trash2, Minus, Plus, ArrowRight } from "lucide-react";

export const Route = createFileRoute("/admin/store/preview/cart")({ component: CartPage });

function CartPage() {
  const fetchCart = useServerFn(getPreviewCart);
  const updateItem = useServerFn(updatePreviewCartItem);
  const clear = useServerFn(clearPreviewCart);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({ queryKey: ["preview-cart"], queryFn: () => fetchCart() });
  const items = data?.items ?? [];
  const subtotal = data?.subtotal_cents ?? 0;
  const shipping = subtotal === 0 ? 0 : subtotal >= 25000 ? 0 : 1500;
  const total = subtotal + shipping;

  const update = useMutation({
    mutationFn: (v: { id: string; quantity: number }) => updateItem({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["preview-cart"] }),
  });
  const reset = useMutation({
    mutationFn: () => clear(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["preview-cart"] }),
  });

  return (
    <div className="px-4 pb-16 pt-6 md:px-10">
      <h1 className="font-display text-3xl font-black text-emerald-50">Sandbox cart</h1>
      <p className="text-xs text-emerald-200/50">Test the shopping flow end-to-end without real charges.</p>

      {isLoading && <p className="mt-8 text-emerald-200/50">Loading…</p>}
      {!isLoading && items.length === 0 && (
        <div className="mt-8 rounded-3xl border border-dashed border-emerald-900/40 p-10 text-center">
          <ShoppingBag className="mx-auto h-8 w-8 text-emerald-300/50" />
          <p className="mt-3 text-sm text-emerald-200/60">Cart is empty.</p>
          <Link
            to={"/admin/store/preview" as any}
            className="mt-4 inline-block rounded-full bg-emerald-500/20 px-4 py-2 text-xs text-emerald-100 ring-1 ring-emerald-400/30"
          >
            Browse storefront
          </Link>
        </div>
      )}

      {items.length > 0 && (
        <div className="mt-8 grid gap-8 md:grid-cols-[1fr_360px]">
          <div className="space-y-3">
            {items.map((it: any) => (
              <div
                key={it.id}
                className="flex gap-3 rounded-2xl border border-emerald-900/40 bg-black/40 p-3"
              >
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-emerald-950/40">
                  {it.product.image_url ? (
                    <img
                      src={it.product.image_url}
                      alt={it.product.title}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm text-emerald-50">{it.product.title}</p>
                  <p className="text-[11px] text-emerald-200/50">
                    {[it.variant.size, it.variant.color].filter(Boolean).join(" · ") || "Default"}
                  </p>
                  <p className="mt-1 text-xs text-emerald-200/70">
                    {it.product.currency} {(it.unit_price_cents / 100).toFixed(2)}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      onClick={() => update.mutate({ id: it.id, quantity: it.quantity - 1 })}
                      className="grid h-7 w-7 place-items-center rounded-full border border-emerald-900/40 text-emerald-200 hover:bg-emerald-500/10"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[20px] text-center text-sm text-emerald-50">
                      {it.quantity}
                    </span>
                    <button
                      onClick={() => update.mutate({ id: it.id, quantity: it.quantity + 1 })}
                      className="grid h-7 w-7 place-items-center rounded-full border border-emerald-900/40 text-emerald-200 hover:bg-emerald-500/10"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => update.mutate({ id: it.id, quantity: 0 })}
                      className="ml-auto rounded-full bg-rose-500/15 p-1.5 text-rose-200 ring-1 ring-rose-400/30"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="font-display text-sm text-emerald-50">
                  {it.product.currency} {(it.line_cents / 100).toFixed(2)}
                </div>
              </div>
            ))}
            <button
              onClick={() => reset.mutate()}
              className="text-xs text-emerald-200/50 hover:text-rose-200"
            >
              Clear cart
            </button>
          </div>

          <aside className="h-fit rounded-2xl border border-emerald-900/40 bg-black/40 p-5">
            <h2 className="font-display text-sm uppercase tracking-widest text-emerald-200/60">
              Order summary
            </h2>
            <div className="mt-4 space-y-1.5 text-sm">
              <Row label="Subtotal" value={`MYR ${(subtotal / 100).toFixed(2)}`} />
              <Row
                label="Shipping"
                value={shipping === 0 ? "Free" : `MYR ${(shipping / 100).toFixed(2)}`}
              />
              <div className="my-3 h-px bg-emerald-900/40" />
              <Row label="Total" value={`MYR ${(total / 100).toFixed(2)}`} bold />
            </div>
            <button
              onClick={() => navigate({ to: "/admin/store/preview/checkout" as any })}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-emerald-500 px-5 py-3 text-sm font-semibold text-emerald-950 shadow-[0_0_28px_rgba(52,211,153,0.4)] hover:bg-emerald-400"
            >
              Checkout <ArrowRight className="h-4 w-4" />
            </button>
            <p className="mt-3 text-[11px] text-amber-200/70">
              Sandbox · no real payment will be processed.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={bold ? "font-display text-emerald-100" : "text-emerald-200/60"}>{label}</span>
      <span className={bold ? "font-display text-emerald-50" : "text-emerald-100"}>{value}</span>
    </div>
  );
}
