import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getCart, updateCartItem } from "@/lib/cart.functions";
import { getRewards } from "@/lib/profile.functions";
import { Trash2, Minus, Plus, ShoppingBag, ArrowRight, RefreshCw, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FullPageLoader } from "@/components/ui/loading";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { useOnceAction } from "@/hooks/use-once-action";
import { useAuth } from "@/lib/auth";


export const Route = createFileRoute("/cart")({
  head: () => ({ meta: [{ title: "Cart — ILWIR" }] }),
  component: CartPage,
});

function fmt(cents: number, c = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: c }).format(cents / 100);
}

function CartPage() {
  const fetchCart = useServerFn(getCart);
  const fetchRewards = useServerFn(getRewards);
  const updateItem = useServerFn(updateCartItem);
  const qc = useQueryClient();
  const nav = useNavigate();
  const { user } = useAuth();
  const lapsed = useIsAuthLapsed();
  const goCheckout = useOnceAction(() => nav({ to: "/checkout" }), 900);

  const rewards = useQuery({
    queryKey: ["rewards", user?.id],
    queryFn: () => fetchRewards({}),
    enabled: !!user,
    staleTime: 60_000,
  });
  const bestReward = (() => {
    const list = (rewards.data?.rewards ?? []) as any[];
    const active = list.filter((r) => r.unlocked && !r.expired);
    if (!active.length) return null;
    return active.reduce((a, b) => (b.percent > a.percent ? b : a));
  })();
  const level = rewards.data?.level ?? 0;


  const EMPTY_CART = { cartId: null, items: [], subtotal: 0, shipping: 0, total: 0 };
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["cart"],
    queryFn: async () => {
      try {
        const res = await fetchCart();
        return res ?? EMPTY_CART;
      } catch (err) {
        // Log structured error then surface a safe empty cart so the UI
        // (and prefetch consumers like Sessions) keep rendering.
        const { logQueryError } = await import("@/lib/query-logger");
        logQueryError(["cart"], err, { source: "cart.query" });
        return EMPTY_CART;
      }
    },
  });
  const mut = useMutation({
    mutationFn: (v: { id: string; quantity: number }) => updateItem({ data: v }),
    // Optimistic update — adjust the cached cart immediately so taps feel instant.
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ["cart"] });
      const prev = qc.getQueryData<any>(["cart"]);
      if (prev) {
        const items = (prev.items ?? [])
          .map((it: any) =>
            it.id === v.id ? { ...it, quantity: v.quantity } : it,
          )
          .filter((it: any) => it.quantity > 0);
        const subtotal = items.reduce(
          (a: number, it: any) =>
            a +
            (it.product_variants?.price_cents ??
              it.product_variants?.products?.price_cents ??
              0) *
              it.quantity,
          0,
        );
        const shipping = prev.shipping ?? 0;
        qc.setQueryData(["cart"], { ...prev, items, subtotal, total: subtotal + shipping });
      }
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["cart"], ctx.prev);
      toast.error(e?.message ?? "Could not update cart");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["cart"] }),
    onSuccess: (_d, v) => {
      if (v.quantity === 0) toast.success("Removed from cart");
    },
  });

  if (isLoading) return <FullPageLoader label="Loading cart" />;
  const items = (data?.items ?? []) as any[];
  if (lapsed && items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]">
        <h1 className="font-display text-3xl font-bold text-pearl">Cart</h1>
        <AuthLapseEmpty title="Sign in to view your cart" />
      </div>
    );
  }
  if (isError) {
    return (
      <div className="mx-auto max-w-2xl p-8 text-center">
        <p className="text-sm text-mist">Couldn't load your cart.</p>
        <Button variant="outline" className="mt-4" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={isFetching ? "mr-2 h-4 w-4 animate-spin" : "mr-2 h-4 w-4"} />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]">
      <h1 className="font-display text-3xl font-bold text-pearl">Cart</h1>
      {items.length === 0 ? (
        <div className="mt-10 grid place-items-center rounded-3xl border border-border bg-card p-10 text-center">
          <ShoppingBag className="h-10 w-10 text-mist" />
          <p className="mt-3 text-sm text-mist">Your cart is empty.</p>
          <Link to="/store" className="mt-4 text-xs uppercase tracking-[0.2em] text-emerald-400">
            Browse store
          </Link>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {items.map((it) => {
            const v = it.product_variants;
            const p = v?.products;
            const img = p?.product_images?.[0]?.url;
            const price = v?.price_cents ?? p?.price_cents ?? 0;
            return (
              <div key={it.id} className="flex gap-3 rounded-2xl border border-border bg-card p-3">
                <div className="h-20 w-20 overflow-hidden rounded-xl bg-onyx/40">
                  {img && <img src={img} alt="" className="h-full w-full object-cover" />}
                </div>
                <div className="flex flex-1 flex-col">
                  <p className="font-semibold text-pearl">{p?.title}</p>
                  <p className="text-xs text-mist">
                    {[v?.size, v?.color].filter(Boolean).join(" / ")}
                  </p>
                  <p className="mt-auto text-sm font-bold text-pearl">{fmt(price * it.quantity)}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <button
                    onClick={() => mut.mutate({ id: it.id, quantity: 0 })}
                    disabled={mut.isPending}
                    className="text-mist hover:text-rose-400 disabled:opacity-50"
                    aria-label="Remove item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <div className="flex items-center gap-2 rounded-full border border-border px-1">
                    <button
                      className="grid h-7 w-7 place-items-center text-mist disabled:opacity-50"
                      disabled={mut.isPending}
                      onClick={() => mut.mutate({ id: it.id, quantity: Math.max(1, it.quantity - 1) })}
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="text-sm text-pearl">{it.quantity}</span>
                    <button
                      className="grid h-7 w-7 place-items-center text-mist disabled:opacity-50"
                      disabled={mut.isPending}
                      onClick={() => mut.mutate({ id: it.id, quantity: it.quantity + 1 })}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {bestReward && (
            <div className="mt-5 flex items-start gap-3 rounded-2xl border border-gold/40 bg-gold/10 p-3 text-pearl">
              <Gift className="mt-0.5 h-4 w-4 text-gold" />
              <p className="text-[12px] leading-snug">
                Level {level}: your <span className="font-mono font-bold text-gold">{bestReward.percent}%</span> code{" "}
                <span className="font-mono font-bold">{bestReward.code}</span> is active — apply it at checkout.
              </p>
            </div>
          )}

          <div className="mt-5 rounded-2xl border border-border bg-card p-4 space-y-2">
            <Row label="Subtotal" value={fmt(data?.subtotal ?? 0)} />
            <Row label="Shipping" value={data?.shipping ? fmt(data.shipping) : "Free"} />
            <div className="my-2 h-px bg-border" />
            <Row label="Total" value={fmt(data?.total ?? 0)} bold />
          </div>


          <Button
            className="mt-5 w-full"
            onClick={goCheckout}
          >
            Checkout <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={bold ? "font-bold text-pearl" : "text-sm text-mist"}>{label}</span>
      <span className={bold ? "font-bold text-pearl" : "text-sm text-pearl"}>{value}</span>
    </div>
  );
}
