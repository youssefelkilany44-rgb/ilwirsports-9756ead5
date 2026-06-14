// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ShoppingBag, Trash2, Minus, Plus, ArrowRight, RefreshCw, Gift, ShieldCheck, Truck, MessageCircle, Crown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FullPageLoader } from "@/components/ui/loading";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { useAuth } from "@/lib/auth";
import { useOnceAction } from "@/hooks/use-once-action";
import { getCart, updateCartItem } from "@/lib/cart.functions";
import { getRewards } from "@/lib/profile.functions";
import {
  getPreviewCart,
  updatePreviewCartItem,
  clearPreviewCart,
} from "@/lib/store-preview.functions";
import type { StorefrontSource, StorefrontMode } from "./types";

export interface CartProps {
  source: StorefrontSource;
  mode: StorefrontMode;
}

type NormalizedCartItem = {
  id: string;
  quantity: number;
  unit_price_cents: number;
  line_cents: number;
  product: { title: string; image_url: string | null; currency: string };
  variant: { size?: string | null; color?: string | null };
};

type NormalizedCart = {
  items: NormalizedCartItem[];
  subtotal_cents: number;
  shipping_cents: number;
  total_cents: number;
  currency: string;
};

const EMPTY: NormalizedCart = {
  items: [],
  subtotal_cents: 0,
  shipping_cents: 0,
  total_cents: 0,
  currency: "MYR",
};

function fmt(cents: number, c = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: c }).format(cents / 100);
}

function normalizeLive(raw: any): NormalizedCart {
  const items: NormalizedCartItem[] = (raw?.items ?? []).map((it: any) => {
    const v = it.product_variants;
    const p = v?.products;
    const unit = v?.price_cents ?? p?.price_cents ?? 0;
    return {
      id: it.id,
      quantity: it.quantity,
      unit_price_cents: unit,
      line_cents: unit * it.quantity,
      product: {
        title: p?.title ?? "Item",
        image_url: p?.product_images?.[0]?.url ?? null,
        currency: p?.currency ?? "MYR",
      },
      variant: { size: v?.size, color: v?.color },
    };
  });
  const subtotal = raw?.subtotal ?? items.reduce((s, it) => s + it.line_cents, 0);
  const shipping = raw?.shipping ?? 0;
  return {
    items,
    subtotal_cents: subtotal,
    shipping_cents: shipping,
    total_cents: raw?.total ?? subtotal + shipping,
    currency: items[0]?.product.currency ?? "MYR",
  };
}

function normalizePreview(raw: any): NormalizedCart {
  const items: NormalizedCartItem[] = (raw?.items ?? []).map((it: any) => ({
    id: it.id,
    quantity: it.quantity,
    unit_price_cents: it.unit_price_cents,
    line_cents: it.line_cents,
    product: {
      title: it.product?.title ?? "Item",
      image_url: it.product?.image_url ?? null,
      currency: it.product?.currency ?? "MYR",
    },
    variant: { size: it.variant?.size, color: it.variant?.color },
  }));
  const subtotal = raw?.subtotal_cents ?? 0;
  const shipping = subtotal === 0 ? 0 : subtotal >= 25000 ? 0 : 1500;
  return {
    items,
    subtotal_cents: subtotal,
    shipping_cents: shipping,
    total_cents: subtotal + shipping,
    currency: items[0]?.product.currency ?? "MYR",
  };
}

export function Cart({ source, mode }: CartProps) {
  const liveGet = useServerFn(getCart);
  const liveUpdate = useServerFn(updateCartItem);
  const previewGet = useServerFn(getPreviewCart);
  const previewUpdate = useServerFn(updatePreviewCartItem);
  const previewClear = useServerFn(clearPreviewCart);
  const fetchRewards = useServerFn(getRewards);

  const qc = useQueryClient();
  const nav = useNavigate();
  const { user } = useAuth();
  const lapsed = useIsAuthLapsed();

  const queryKey = source === "live" ? ["cart"] : ["preview-cart"];
  const checkoutHref = source === "live" ? "/checkout" : "/admin/store/preview/checkout";
  const storeHref = source === "live" ? "/store" : "/admin/store/preview";
  const goCheckout = useOnceAction(() => nav({ to: checkoutHref as any }), 900);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey,
    queryFn: async (): Promise<NormalizedCart> => {
      try {
        if (source === "preview") return normalizePreview(await previewGet());
        return normalizeLive((await liveGet()) ?? {});
      } catch (err) {
        if (source === "live") {
          const { logQueryError } = await import("@/lib/query-logger");
          logQueryError(queryKey, err, { source: "cart.query" });
        }
        return EMPTY;
      }
    },
  });

  // Rewards only live + real cart
  const rewards = useQuery({
    queryKey: ["rewards", user?.id],
    queryFn: () => fetchRewards({}),
    enabled: source === "live" && mode === "real" && !!user,
    staleTime: 60_000,
  });
  const bestReward = (() => {
    if (source !== "live") return null;
    const list = (rewards.data?.rewards ?? []) as any[];
    const active = list.filter((r) => r.unlocked && !r.expired);
    if (!active.length) return null;
    return active.reduce((a, b) => (b.percent > a.percent ? b : a));
  })();
  const level = rewards.data?.level ?? 0;

  const updateMut = useMutation({
    mutationFn: async (v: { id: string; quantity: number }) => {
      if (source === "preview") return previewUpdate({ data: v });
      return liveUpdate({ data: v });
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey });
      if (v.quantity === 0) toast.success("Removed from cart");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update cart"),
  });

  const clearMut = useMutation({
    mutationFn: async () => {
      if (source === "preview") return previewClear();
      // Live: removing items one at a time = no bulk clear endpoint.
      const items = data?.items ?? [];
      for (const it of items) await liveUpdate({ data: { id: it.id, quantity: 0 } });
      return { ok: true };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey }),
  });

  if (isLoading) return <FullPageLoader label="Loading cart" />;
  const items = data?.items ?? [];

  if (source === "live" && lapsed && items.length === 0) {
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

  const currency = data?.currency ?? "MYR";

  return (
    <div className="mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold text-pearl">Cart</h1>
        {mode === "sandbox" && (
          <span className="rounded-full bg-amber-400/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-100 ring-1 ring-amber-300/40">
            Sandbox
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <div className="mt-10 grid place-items-center rounded-3xl border border-border bg-card p-10 text-center">
          <ShoppingBag className="h-10 w-10 text-mist" />
          <p className="mt-3 text-sm text-mist">Your cart is empty.</p>
          <Link to={storeHref as any} className="mt-4 text-xs uppercase tracking-[0.2em] text-emerald-400">
            Browse store
          </Link>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {items.map((it) => (
            <div key={it.id} className="flex gap-3 rounded-2xl border border-border bg-card p-3">
              <div className="h-20 w-20 overflow-hidden rounded-xl bg-onyx/40">
                {it.product.image_url && (
                  <img src={it.product.image_url} alt="" className="h-full w-full object-cover" />
                )}
              </div>
              <div className="flex flex-1 flex-col">
                <p className="font-semibold text-pearl">{it.product.title}</p>
                <p className="text-xs text-mist">
                  {[it.variant.size, it.variant.color].filter(Boolean).join(" / ") || "Default"}
                </p>
                <p className="mt-auto text-sm font-bold text-pearl">
                  {fmt(it.line_cents, currency)}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <button
                  onClick={() => updateMut.mutate({ id: it.id, quantity: 0 })}
                  disabled={updateMut.isPending}
                  className="text-mist hover:text-rose-400 disabled:opacity-50"
                  aria-label="Remove item"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-2 rounded-full border border-border px-1">
                  <button
                    className="grid h-7 w-7 place-items-center text-mist disabled:opacity-50"
                    disabled={updateMut.isPending}
                    onClick={() =>
                      updateMut.mutate({ id: it.id, quantity: Math.max(1, it.quantity - 1) })
                    }
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="text-sm text-pearl">{it.quantity}</span>
                  <button
                    className="grid h-7 w-7 place-items-center text-mist disabled:opacity-50"
                    disabled={updateMut.isPending}
                    onClick={() => updateMut.mutate({ id: it.id, quantity: it.quantity + 1 })}
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {bestReward && (
            <div className="mt-5 flex items-start gap-3 rounded-2xl border border-gold/40 bg-gold/10 p-3 text-pearl">
              <Gift className="mt-0.5 h-4 w-4 text-gold" />
              <p className="text-[12px] leading-snug">
                Level {level}: your <span className="font-mono font-bold text-gold">{bestReward.percent}%</span> code{" "}
                <span className="font-mono font-bold">{bestReward.code}</span> is active — apply it at checkout.
              </p>
            </div>
          )}

          <div className="mt-5 space-y-2 rounded-2xl border border-border bg-card p-4">
            <Row label="Subtotal" value={fmt(data?.subtotal_cents ?? 0, currency)} />
            <Row
              label="Shipping"
              value={data?.shipping_cents ? fmt(data.shipping_cents, currency) : "Free"}
            />
            <div className="my-2 h-px bg-border" />
            <Row label="Total" value={fmt(data?.total_cents ?? 0, currency)} bold />
          </div>

          {mode === "sandbox" && (
            <button
              onClick={() => clearMut.mutate()}
              className="text-xs text-mist hover:text-rose-400"
            >
              Clear sandbox cart
            </button>
          )}

          <Button className="mt-5 w-full" onClick={goCheckout}>
            Checkout <ArrowRight className="ml-2 h-4 w-4" />
          </Button>

          {mode === "sandbox" && (
            <p className="mt-2 text-center text-[11px] text-amber-200/70">
              Sandbox · no real charges.
            </p>
          )}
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
