// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ShoppingBag,
  Trash2,
  Minus,
  Plus,
  ArrowRight,
  RefreshCw,
  Gift,
  ShieldCheck,
  Truck,
  MessageCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FullPageLoader } from "@/components/ui/loading";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { BackButton } from "@/components/navigation/BackButton";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { useAuth } from "@/lib/auth";
import { clearGuestBag, guestCheckoutHref, readGuestBag, type GuestBagLine } from "@/lib/guest-bag";
import {useCustomerCommerceRealtime} from "@/hooks/use-customer-commerce-realtime";
import { useOnceAction } from "@/hooks/use-once-action";
import { getCart, updateCartItem } from "@/lib/cart.functions";
import { authBoot } from "@/lib/auth-boot";
import { customerReadKey, readForCustomer } from "@/lib/store/customer-read-scope";
import { requireCartRead, requireCartEdit, optimisticCartQuantity } from "@/lib/store/cart-edit-contract";
import { getRewards } from "@/lib/profile.functions";
import {
  getPreviewCart,
  updatePreviewCartItem,
  clearPreviewCart,
} from "@/lib/store-preview.functions";
import type { StorefrontSource, StorefrontMode } from "./types";
import { formatPriceCents } from "@/lib/store-pricing";
import { getStoreOffersPublic } from "@/lib/store-offers.functions";
import { computeGwpState, formatMoney } from "@/lib/store-offers";
import { parseQuoteLineIssues, useCommerceQuote, type QuoteLineIssue } from "@/hooks/useCommerceQuote";
import { parseQuoteRefusal } from "@/lib/commerce-quote";
import { CommerceQuoteSummary } from "./CommerceQuoteSummary";
import { GuestWelcomeDiscountNote } from "./GuestWelcomeDiscountNote";
import { LuxuryMediaThumb } from "./LuxuryMediaThumb";
import { useRealtimePaymentMethods } from "@/lib/use-realtime-payment-methods";
import { cartRowsToQuoteItems } from "@/lib/commerce-line-request";
import type { ProductCustomizationSnapshot } from "@/lib/product-personalization";
import { trackRemoveFromCart, trackViewCart } from "@/lib/commerce-events";
import { STORE_OFFERS_KEY } from "@/lib/store-offers-key";

import { useI18n } from "@/lib/i18n";
import { localizedPartValue } from "@/lib/input-display-i18n";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { TrustRow } from "./TrustRow";

export interface CartProps {
  source: StorefrontSource;
  mode: StorefrontMode;
  /** Drawer owns the sole visible heading and close control. */
  embedded?: boolean;
}

type NormalizedCartItem = {
  id: string;
  variant_id: string | null;
  customization: ProductCustomizationSnapshot | null;
  quantity: number;
  unit_price_cents: number;
  line_cents: number;
  product: {
    title: string;
    image_url: string | null;
    currency: string;
    id: string | null;
    slug: string | null;
    kind?: "physical" | "power_up";
  };
  variant: {
    size?: string | null;
    color?: string | null;
    package_title?: string | null;
  };
};

type NormalizedCart = {
  items: NormalizedCartItem[];
  subtotal_cents: number;
  shipping_cents: number;
  total_cents: number;
  currency: string;
  free_above_cents?: number | null;
  bundle_discount?: number;
  signup_discount?: number;
  signup_pct?: number;
  all_digital?: boolean;
};

const EMPTY: NormalizedCart = {
  items: [],
  subtotal_cents: 0,
  shipping_cents: 0,
  total_cents: 0,
  currency: "MYR",
  free_above_cents: null,
  bundle_discount: 0,
  signup_discount: 0,
  signup_pct: 0,
};

function fmt(cents: number, c = "MYR") {
  return formatPriceCents(cents, c);
}

function normalizeLive(raw: any): NormalizedCart {
  const items: NormalizedCartItem[] = (raw?.items ?? []).map((it: any) => {
    const v = it.product_variants;
    const p = v?.products;
    const unit = v?.price_cents ?? p?.price_cents ?? 0;
    return {
      id: it.id,
      variant_id: it.variant_id ?? v?.id ?? null,
      customization: it.customer_input_snapshot ?? null,
      quantity: it.quantity,
      unit_price_cents: unit,
      line_cents: unit * it.quantity,
      product: {
        title: p?.title ?? "Item",
        // Prefer variant-specific or package-specific image_id first (e.g. Match Kit vs Signal Jersey),
        // then sort product_images by position before picking the primary.
        image_url: (() => {
          const imgs = (p?.product_images ?? []) as Array<{ id?: string; url?: string; position?: number }>;
          const preferredId = v?.image_id ?? v?.product_packages?.image_id ?? null;
          if (preferredId) {
            const matched = imgs.find((img) => img.id === preferredId && img.url);
            if (matched?.url) return matched.url;
          }
          return (
            v?.image_url ??
            imgs
              .slice()
              .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]?.url ??
            p?.image_url ??
            p?.thumbnail_url ??
            null
          );
        })(),
        currency: p?.currency ?? "MYR",
        id: p?.id ?? null,
        slug: p?.slug ?? null,
        kind: (p?.product_kind as "physical" | "power_up" | undefined) ?? "physical",
      },
      variant: {
        size: v?.size,
        color: v?.color,
        package_title: v?.product_packages?.title,
      },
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
    free_above_cents: raw?.free_above_cents ?? null,
    bundle_discount: raw?.bundle_discount ?? 0,
    signup_discount: raw?.signup_discount ?? 0,
    signup_pct: raw?.signup_pct ?? 0,
    all_digital: raw?.all_digital ?? false,
  };
}

function normalizePreview(raw: any): NormalizedCart {
  const items: NormalizedCartItem[] = (raw?.items ?? []).map((it: any) => ({
    id: it.id,
    variant_id: it.variant_id ?? null,
    customization: it.customer_input_snapshot ?? null,
    quantity: it.quantity,
    unit_price_cents: it.unit_price_cents,
    line_cents: it.line_cents,
    product: {
      title: it.product?.title ?? "Item",
      image_url: it.product?.image_url ?? null,
      currency: it.product?.currency ?? "MYR",
      id: it.product?.id ?? null,
      slug: it.product?.slug ?? null,
    },
    variant: {
      size: it.variant?.size,
      color: it.variant?.color,
      package_title: it.variant?.package_title,
    },
  }));
  const subtotal = raw?.subtotal_cents ?? 0;
  // Shipping is the server's answer, from shipping_rates. It used to be
  // recomputed here as `subtotal >= 25000 ? 0 : 1000` — a second pricing policy
  // hardcoded in the browser, which would have gone on quoting the old rate
  // after the owner changed the real one.
  const shipping = raw?.shipping_cents ?? 0;
  return {
    items,
    subtotal_cents: subtotal,
    shipping_cents: shipping,
    total_cents: raw?.total_cents ?? subtotal + shipping,
    currency: items[0]?.product.currency ?? "MYR",
    free_above_cents: raw?.free_above_cents ?? null,
  };
}

export function Cart({ source, mode, embedded = false }: CartProps) {
  const { t } = useI18n();
  const liveGet = useServerFn(getCart);
  const liveUpdate = useServerFn(updateCartItem);
  const previewGet = useServerFn(getPreviewCart);
  const previewUpdate = useServerFn(updatePreviewCartItem);
  const previewClear = useServerFn(clearPreviewCart);
  const fetchRewards = useServerFn(getRewards);

  const qc = useQueryClient();
  const nav = useNavigate();
  const router = useRouter();
  const { user, authConfirmed, actorRevision } = useAuth();
  // Guest bag: the single line a signed-out visitor last added, kept in this
  // browser by useAddToCartFlow. Read only once auth has settled, so a
  // signed-in customer never sees a guest line beside their real cart.
  const [guestLine, setGuestLine] = useState<GuestBagLine | null>(null);
  useEffect(() => {
    if (!authConfirmed) return;
    setGuestLine(user ? null : readGuestBag());
  }, [authConfirmed, user]);
  const lapsed = useIsAuthLapsed();
  const actor = user?.id ?? null;
  useCustomerCommerceRealtime(source === "live" && authConfirmed ? actor : null, actorRevision);
  const isCurrent = () => {
    if (source === "preview") return true;
    const now = authBoot.getState();
    return now.authConfirmed && now.user?.id === actor && now.actorRevision === actorRevision;
  };
  const scoped = <T,>(read: (transport: { signal?: AbortSignal; fetch: typeof globalThis.fetch }) => Promise<T>, signal?: AbortSignal) =>
    readForCustomer({ actor, revision: actorRevision, signal, current: authBoot.getState, read });
  const queryKey = source === "live" ? customerReadKey("cart", actor, actorRevision, "bag") : ["preview-cart"];
  const cartFamily = source === "live" ? ["cart"] : ["preview-cart"];
  const checkoutHref = source === "live" ? "/checkout" : "/admin/store/preview/checkout";
  const storeHref = source === "live" ? "/store" : "/admin/store/preview";
  const goCheckout = useOnceAction(() => nav({ to: checkoutHref as any }), 900);
  // Warm route code only: no order creation, price or payment authority is cached.
  useEffect(() => {
    if (source !== "live" || !actor || !authConfirmed) return;
    void router.preloadRoute({ to: checkoutHref as any }).catch(() => {});
  }, [router, checkoutHref, source, actor, authConfirmed]);

  // Store the RAW server response and normalize at READ time (below). This is
  // the same pattern Checkout uses, and it is the fix for the "/cart crash":
  // prefetch.ts (and any other writer) can populate this SAME ["cart"] key with
  // raw getCart output, whose items expose `product_variants` — not the
  // normalized `product`. Reading raw as if normalized threw "Cannot read
  // properties of undefined (reading 'id')". Normalizing on read makes Cart
  // robust to whatever shape sits in the cache.
  const {
    data: raw,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery<any>({
    queryKey,
    enabled: source === "preview" || (!!actor && authConfirmed),
    refetchOnMount: "always", // the bag always shows server truth (money screen)
    queryFn: async ({ signal }): Promise<any> => {
      try {
        return requireCartRead(source === "preview" ? await previewGet() : await scoped(transport => liveGet(transport), signal));
      } catch (err) {
        if (source === "live") {
          const { logQueryError } = await import("@/lib/query-logger");
          logQueryError(queryKey, err, { source: "cart.query" });
        }
        throw err;
      }
    },
    // The bag has its own inline error + Retry state (data-testid="cart-error");
    // a failed read must never blank the whole Store screen.
    throwOnError: false,
  });
  const data: NormalizedCart = useMemo(() => {
    if (!raw) return EMPTY;
    return source === "preview" ? normalizePreview(raw) : normalizeLive(raw);
  }, [raw, source]);
  const cartProductIds = useMemo(
    () => Array.from(new Set((data.items ?? []).map((it) => it.product.id).filter((id): id is string => Boolean(id)))),
    [data.items],
  );
  const cartPaymentMethods = useRealtimePaymentMethods({
    domain: "store",
    productIds: cartProductIds,
    errorToastHandledLocally: true,
  });
  const hasMixedRailConflict =
    source === "live" &&
    cartProductIds.length > 1 &&
    !cartPaymentMethods.isRefreshing &&
    !cartPaymentMethods.isError &&
    Array.isArray(cartPaymentMethods.rails) &&
    cartPaymentMethods.rails.length === 0;
  const quoteQuery = useCommerceQuote({
    items: cartRowsToQuoteItems(raw?.items ?? []),
    shipping_country: "MY",
  }, user?.id ?? null, !!user, source);
  // A personalised line added before kit printing went live (or whose printing
  // options changed) makes the server refuse the whole quote. Map that refusal
  // back onto the exact bag line so the shopper can fix or remove it.
  const lineIssues: QuoteLineIssue[] = quoteQuery.isError ? parseQuoteLineIssues(quoteQuery.error) : [];
  // FR-E05 — cart-level refusals (mixed currency, zero total, no shipping rate)
  // get specific, actionable copy instead of the generic price error. A
  // zero-total bag must never lead to the payment rail, so checkout stays
  // disabled exactly as it already is for any quote error.
  const refusal = quoteQuery.isError ? parseQuoteRefusal(quoteQuery.error) : null;
  const quoteErrorKey = refusal === "QUOTE_MIXED_CURRENCY" ? "commerce.quote.mixedCurrency"
    : refusal === "QUOTE_ZERO_TOTAL_USE_FREE_CLAIM" ? "commerce.quote.zeroTotal"
    : refusal === "QUOTE_SHIPPING_UNAVAILABLE" ? "commerce.quote.shippingUnavailable"
    : refusal === "QUOTE_SIGN_IN_REQUIRED" ? "commerce.quote.signInRequired"
    : "commerce.quote.error";
  const issueFor = (it: NormalizedCartItem): QuoteLineIssue | null =>
    lineIssues.find((issue) => issue.variantId === it.variant_id &&
      (issue.code === "QUOTE_LINE_NEEDS_CONFIGURATION" ? !it.customization : !!it.customization)) ?? null;
  const productHref = source === "live" ? "/product/$slug" : "/admin/store/preview/product/$slug";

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
  // One order discount applies per order, and the best one wins: commerce-quote
  // pits member, welcome and promo against each other and keeps exactly one
  // (src/lib/commerce-quote.ts, `winner`). So the level code is only worth
  // advertising when applying it would actually beat what is already applied -
  // on a first-purchase bag it ties the 10% welcome discount and changes
  // nothing, and the old banner promised a saving that could not happen.
  const appliedOrderDiscountPct = (() => {
    const q = quoteQuery.data as { order_discounts?: { amount_cents?: number }[]; eligible_order_subtotal_cents?: number } | undefined;
    const amount = (q?.order_discounts ?? []).reduce((sum, d) => sum + (d.amount_cents ?? 0), 0);
    const base = q?.eligible_order_subtotal_cents ?? 0;
    if (!amount || !base) return 0;
    return Math.round((amount / base) * 100);
  })();
  const rewardWouldHelp = !!bestReward && bestReward.percent > appliedOrderDiscountPct;

  // STORE PASS H — GWP + volume tier offers, evaluated purely from the
  // current cart. The order-creation server fn re-computes authoritatively.
  // STORE_OFFERS_KEY is shared with PromoBanner: one key, one request — two
  // keys for the identical fetch used to double the round-trip on every
  // store view.
  const fetchOffers = useServerFn(getStoreOffersPublic);
  const offers = useQuery({
    queryKey: STORE_OFFERS_KEY,
    queryFn: () => fetchOffers(),
    staleTime: 60_000,
    retry: false,
    throwOnError: false,
    meta: { errorHandledLocally: true },
  });
  const gwpState = computeGwpState(data?.subtotal_cents ?? 0, offers.data?.gwp ?? null);

  // Spec 006 §9.2 / S-D01: Sequenced discounts — max(welcome, member) with ONE
  // sentence naming the winner. Stacking and competing upgrade teasers removed.
  const currency = data?.currency ?? "MYR";

  const editLine = async (v: { id: string; quantity: number }) => {
    const result = source === "preview"
      ? await previewUpdate({ data: v })
      : await scoped(transport => liveUpdate({ data: v, ...transport }));
    return requireCartEdit(result, source === "live" ? v : undefined);
  };
  const editLock = useRef(false);
  const updateMut = useMutation({
    retry: false,
    mutationFn: editLine,
    onMutate: async (v) => {
      if (!isCurrent()) throw new Error("Your bag changed. Please try again.");
      await qc.cancelQueries({ queryKey: cartFamily });
      if (!isCurrent()) throw new Error("Your bag changed. Please try again.");
      const previous = qc.getQueryData<any>(queryKey);
      if (previous) qc.setQueryData(queryKey, optimisticCartQuantity(previous, v, source));
      return { previous };
    },
    onSuccess: (_d, v, snapshot) => {
      if (!isCurrent()) return;
      if (v.quantity === 0) {
        toast.success(t("store.cart.removed"));
        // Canonical GA4 removal: the removed line's real identity.
        const gone = (snapshot?.previous
          ? (source === "preview" ? normalizePreview(snapshot.previous) : normalizeLive(snapshot.previous)).items
          : data?.items ?? []).find((it) => it.id === v.id);
        if (gone && source === "live") {
          trackRemoveFromCart({
            item_id: gone.product.id ?? gone.id ?? "unknown",
            item_name: gone.product.title,
            price: (gone.line_cents ?? 0) / 100 / Math.max(1, gone.quantity),
            quantity: gone.quantity,
            currency: currency,
          });
        }
      }
    },
    onError: (e: any, _v, snapshot) => {
      if (!isCurrent()) return;
      if (snapshot?.previous) qc.setQueryData(queryKey, snapshot.previous);
      toast.error(e?.message ?? t("store.cart.updateFailed"));
    },
    onSettled: async () => {
      try { await qc.invalidateQueries({ queryKey: cartFamily }); }
      finally { editLock.current = false; }
    },
  });

  const clearMut = useMutation({
    retry: false,
    mutationFn: async () => {
      if (source === "preview") return requireCartEdit(await previewClear());
      // Clear precisely the lines the shopper saw. Never swallow a partial failure.
      for (const it of data?.items ?? []) await editLine({ id: it.id, quantity: 0 });
      return { ok: true };
    },
    onError: (e: any) => { if (isCurrent()) toast.error(e?.message ?? t("store.cart.updateFailed")); },
    onSettled: async () => {
      try { await qc.invalidateQueries({ queryKey: cartFamily }); }
      finally { editLock.current = false; }
    },
  });
  const editing = updateMut.isPending || clearMut.isPending;
  const updateLine = (v: { id: string; quantity: number }) => {
    if (editLock.current || editing) return;
    editLock.current = true;
    updateMut.mutate(v);
  };
  const clearBag = () => {
    if (editLock.current || editing) return;
    editLock.current = true;
    clearMut.mutate();
  };

  // Canonical GA4 view_cart: once per cart load, real lines only (live mode).
  const viewCartSent = useRef(false);
  if (!viewCartSent.current && source === "live" && (data?.items ?? []).length > 0) {
    viewCartSent.current = true;
    trackViewCart({
      items: data.items.map((it) => ({
        item_id: it.product.id ?? it.id ?? "unknown",
        item_name: it.product.title,
        price: (it.unit_price_cents ?? 0) / 100,
        quantity: it.quantity,
        currency: it.product.currency ?? "MYR",
      })),
      currency: data.currency ?? "MYR",
    });
  }

  // A bag we have not read is not an empty bag. The empty state is a claim about the shopper's own
  // bag, so it may only render once a settled answer says empty. Signed out, the server bag cannot
  // exist at all; that is a different state, not an empty one.
  const bagKnown = raw !== undefined;
  const signedOutConfirmed = source === "live" && authConfirmed === true && !actor;
  const bagUnread = source === "live" && !bagKnown && !isError && !signedOutConfirmed;
  const bagRechecking = bagKnown && !isError && isFetching && (raw?.items?.length ?? 0) === 0;

  // A signed-out visitor whose bag is saved in this browser has something real
  // to show, so the server-bag spinner must not hold the page for a query that
  // cannot return their line. The gate still wins for anyone signed in.
  const guestBagOnly = signedOutConfirmed && guestLine != null;
  if (!guestBagOnly && (isLoading || (source === "live" && authConfirmed === false) || bagUnread || bagRechecking)) {
    return (
      <div
        data-testid="cart-loading"
        role="status"
        aria-busy="true"
        aria-label={t("cart.loading")}
        className="motion-reduce:animate-none"
      >
        <FullPageLoader label={t("cart.loading")} />
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" data-testid="cart-failed" className="mx-auto max-w-2xl p-8 text-center">
        <div data-testid="cart-error">
          <p className="text-sm text-mist">{(error as Error)?.message || t("cart.loadError")}</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={isFetching ? "mr-2 h-4 w-4 animate-spin" : "mr-2 h-4 w-4"} />
            {isFetching ? t("common.retrying") : t("common.tryAgain")}
          </Button>
        </div>
      </div>
    );
  }

  const items = data?.items ?? [];
  // A guest's saved line lives in this browser, not in the server cart — but it
  // is still a line in the bag. Counting it keeps the drawer header and the
  // container state from announcing an empty bag beside it (23 Dec 2026).
  const bagLineCount = items.length > 0 ? items.length : guestLine ? 1 : 0;

  if (source === "live" && lapsed && items.length === 0) {
    return (
      <div
        data-testid="cart-restricted"
        className={embedded ? "min-w-0 p-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]" : "mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]"}
      >
        {!embedded && (
          <>
            <div className="mb-1"><BackButton fallbackTo="/store" /></div>
            <h1 className="font-display text-3xl font-bold text-pearl">{t("store.cart")}</h1>
          </>
        )}
        <AuthLapseEmpty title={t("cart.signIn")} />
      </div>
    );
  }

  return (
    <div
      data-testid={bagLineCount === 0 ? "cart-empty-container" : "cart-success"}
      className={embedded
        ? "min-w-0 p-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]"
        : "mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]"}
    >
      {!embedded && (
        <>
          <div className="mb-1">
            <BackButton fallbackTo={source === "preview" ? "/admin/store/preview" : "/store"} />
          </div>
        </>
      )}
      <div className="flex items-center justify-between">
        <div>
          {!embedded ? (
            <>
              <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-gold/80">
                {t("store.cart.atelier")}
              </p>
              <h1 className="font-display text-3xl font-bold text-pearl">{t("cart.bag")}</h1>
            </>
          ) : (
            <p className="text-xs text-mist" role="status">
              {bagLineCount === 0 ? "Your bag is empty" : `${bagLineCount} ${bagLineCount === 1 ? "line" : "lines"} in your bag`}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {mode === "sandbox" && (
            <span className="rounded-full bg-amber-400/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-100 ring-1 ring-amber-300/40">
              {t("store.cart.sandbox")}
            </span>
          )}
          {items.length > 0 && (
            <button
              type="button"
              onClick={clearBag}
              disabled={editing}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-mist transition hover:border-rose-400/40 hover:text-rose-400 disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" /> {t("store.cart.clearBag")}
            </button>
          )}
        </div>
      </div>

      {items.length === 0 && guestLine ? (
        <div
          data-testid="cart-guest-line"
          className={`${embedded ? "mt-4 p-4" : "mt-10 p-6"} rounded-3xl border border-gold/30 bg-gradient-to-b from-card to-background`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-gold/80">
            {t("cart.guestSaved")}
          </p>
          <div className="mt-3 flex items-start gap-3">
            {guestLine.imageUrl ? (
              <img
                src={guestLine.imageUrl}
                alt=""
                loading="lazy"
                className="h-16 w-16 rounded-xl object-cover"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-sm font-semibold text-pearl">
                {guestLine.title ?? guestLine.slug}
              </p>
              <p className="mt-1 text-xs text-mist">
                {guestLine.qty} ×{" "}
                {new Intl.NumberFormat("en-MY", {
                  style: "currency",
                  currency: guestLine.currency ?? "MYR",
                }).format((guestLine.priceCents ?? 0) / 100)}
              </p>
            </div>
          </div>
          <div
            data-testid="cart-guest-summary"
            className="mt-3 space-y-1.5 border-t border-border/60 pt-3"
          >
            <div className="flex items-center justify-between gap-4 text-sm">
              <span className="text-mist">{t("cart.subtotal")}</span>
              <span
                className="font-semibold tabular-nums text-pearl notranslate"
                translate="no"
              >
                {fmt((guestLine.priceCents ?? 0) * guestLine.qty, guestLine.currency ?? "MYR")}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 text-sm">
              <span className="font-medium text-pearl">{t("cart.total")}</span>
              <span
                data-testid="cart-guest-total"
                className="font-display text-lg font-bold tabular-nums text-pearl notranslate"
                translate="no"
              >
                {fmt((guestLine.priceCents ?? 0) * guestLine.qty, guestLine.currency ?? "MYR")}
              </span>
            </div>
          </div>
          <p className="mt-3 text-xs text-mist">{t("cart.guestSavedNote")}</p>
          <GuestWelcomeDiscountNote />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              to={guestCheckoutHref(guestLine) as any}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-background"
            >
              {t("cart.guestContinue")} <ArrowRight className="h-3 w-3" />
            </Link>
            <button
              type="button"
              onClick={() => {
                clearGuestBag();
                setGuestLine(null);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-mist hover:border-rose-400/40 hover:text-rose-400"
            >
              <Trash2 className="h-3 w-3" /> {t("cart.remove")}
            </button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div
          data-testid="cart-empty"
          className={`${embedded ? "mt-4 p-5" : "mt-10 p-10"} grid place-items-center rounded-3xl border border-gold/30 bg-gradient-to-b from-card to-background text-center`}
        >
          <div className="grid h-14 w-14 place-items-center rounded-full bg-gold/10 ring-1 ring-gold/30">
            <ShoppingBag className="h-6 w-6 text-gold" />
          </div>
          <p className="mt-4 font-display text-lg text-pearl">{t("cart.empty")}</p>
          <p className="mt-1 text-xs text-mist">{t("cart.emptyBody")}</p>
          <Link
            to={storeHref as any}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-gold hover:bg-gold/20"
          >
            {t("cart.browse")} <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {items.map((it) => {
            const issue = issueFor(it);
            return (
            <div key={it.id} data-testid={issue ? "cart-line-needs-printing" : undefined}
              className={`rounded-2xl border bg-gradient-to-br from-card to-muted/40 p-3 ring-1 ring-transparent transition hover:ring-emerald-500/20 ${issue ? "border-amber-400/50" : "border-border"}`}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <LuxuryMediaThumb
                  src={it.product.image_url}
                  alt={it.product.title}
                  size="lg"
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 break-words font-semibold leading-snug text-pearl">
                      {it.product.title}
                      {it.product.kind === "power_up" && (
                        <span className="ml-2 inline-block rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-amber-200">
                          {t("store.cart.digitalNoShipping")}
                        </span>
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => updateLine({ id: it.id, quantity: 0 })}
                      disabled={editing}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-mist transition hover:bg-rose-400/10 hover:text-rose-400 disabled:opacity-50 sm:hidden"
                      aria-label={`${t("cart.remove")}: ${it.product.title}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-0.5 text-xs text-mist">
                    {it.product.kind === "power_up"
                      ? t("store.cart.powerUpAfterPayment")
                      : [it.variant.package_title, it.variant.size, it.variant.color]
                          .filter(Boolean)
                          .join(" / ") || t("store.cart.defaultVariant")}
                  </p>
                  {it.customization?.display?.length ? (
                    <p className="mt-1 text-xs text-gold/90">
                      {it.customization.display.map((part) => localizedPartValue(part, t)).join(" / ")}
                    </p>
                  ) : null}
                  <p className="mt-2 text-sm font-bold tabular-nums text-pearl notranslate" translate="no">
                    {fmt(it.line_cents, it.product.currency)}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-border/60 pt-2.5 sm:flex-col sm:items-end sm:justify-center sm:gap-2 sm:border-t-0 sm:pt-0">
                <span className="text-[11px] font-medium text-mist sm:hidden">{t("cart.quantity")}</span>
                <button
                  type="button"
                  onClick={() => updateLine({ id: it.id, quantity: 0 })}
                  disabled={editing}
                  className="hidden h-10 w-10 place-items-center rounded-full text-mist transition hover:bg-rose-400/10 hover:text-rose-400 disabled:opacity-50 sm:grid"
                  aria-label={`${t("cart.remove")}: ${it.product.title}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1.5 rounded-full border border-border px-1">
                  <button
                    className="grid h-10 w-10 place-items-center text-mist disabled:opacity-50"
                    type="button"
                    disabled={editing || it.quantity <= 1}
                    onClick={() => updateLine({ id: it.id, quantity: it.quantity - 1 })}
                    aria-label={t("store.cart.decreaseQuantity", { item: it.product.title })}
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-5 text-center text-sm text-pearl tabular-nums" aria-live="polite">{it.quantity}</span>
                  <button
                    className="grid h-10 w-10 place-items-center text-mist disabled:opacity-50"
                    type="button"
                    disabled={editing || it.quantity >= 20}
                    onClick={() => updateLine({ id: it.id, quantity: it.quantity + 1 })}
                    aria-label={t("store.cart.increaseQuantity", { item: it.product.title })}
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
            {issue && (
              <div role="alert" className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3">
                <p className="text-xs leading-snug text-amber-100">
                  {t(issue.code === "QUOTE_LINE_CONFIG_STALE" ? "commerce.lineIssue.stale" : "commerce.lineIssue.needsPrinting")}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {it.product.slug && (
                    <Button type="button" size="sm" className="min-h-[44px] bg-gold text-emerald-950 hover:bg-amber-300"
                      onClick={() => nav({ to: productHref as any, params: { slug: it.product.slug } as any })}>
                      {t("commerce.lineIssue.choosePrinting")}
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="outline" className="min-h-[44px]"
                    disabled={editing}
                    aria-label={`${t("commerce.lineIssue.remove")}: ${it.product.title}`}
                    onClick={() => updateLine({ id: it.id, quantity: 0 })}>
                    {t("commerce.lineIssue.remove")}
                  </Button>
                </div>
              </div>
            )}
            </div>
            );
          })}

          {bestReward && rewardWouldHelp && (
            <div className="mt-5 flex items-start gap-3 rounded-2xl border border-gold/40 bg-gradient-to-r from-gold/10 via-gold/5 to-transparent p-3 text-pearl">
              <Gift className="mt-0.5 h-4 w-4 text-gold" />
              <p className="text-[12px] leading-snug">
                {t("store.cart.rewardActiveBanner", {
                  level,
                  percent: bestReward.percent,
                  code: bestReward.code,
                })}
              </p>
            </div>
          )}

          {/* CH1: gift-with-purchase progress — server-computed offer, honest thresholds */}
          <GwpProgress state={gwpState} currency={currency} />

          <div
            role="region"
            aria-label="Order summary"
            className="relative mt-5 space-y-2 rounded-2xl border border-gold/20 bg-card p-4"
          >
            {lineIssues.length > 0 && (
              <p role="alert" data-testid="cart-line-issues-summary" className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-100">
                {t("commerce.lineIssue.summary", { count: items.filter((it) => issueFor(it)).length || lineIssues.length })}
              </p>
            )}
            {lineIssues.length > 0 ? null : (
              quoteQuery.data && !quoteQuery.isError ? <>
                <CommerceQuoteSummary quote={quoteQuery.data} hideShipping />
              </> : <div role={quoteQuery.isError ? "alert" : "status"} data-testid={refusal ? `cart-quote-refusal-${refusal}` : undefined} className="space-y-2 py-2 text-center text-sm">
                {items.every(it=>it.product.currency===currency) && <div className="flex items-center justify-between gap-4 text-left" data-testid="cart-provisional-subtotal">
                  <span>{t("cart.subtotal")}</span><span className="font-semibold tabular-nums">{fmt(items.reduce((sum,it)=>sum+it.line_cents,0),currency)}</span>
                </div>}
                <p className="text-xs text-mist">{t(quoteQuery.isError ? quoteErrorKey : "commerce.quote.pendingDetails")}</p>
                {quoteQuery.isError && (
                  <Button variant="outline" size="sm" onClick={() => quoteQuery.refetch()}>
                    <RefreshCw className="mr-2 h-4 w-4" />{t("common.retry")}
                  </Button>
                )}
              </div>
            )}

            {hasMixedRailConflict && (
              <div
                role="alert"
                data-testid="cart-mixed-rail-conflict"
                className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-left text-xs text-amber-100"
              >
                <p className="font-semibold">Mixed payment methods in your cart</p>
                <p className="mt-1 text-amber-100/80">
                  Some items in your bag require different payment methods and cannot be paid together in one checkout. Remove one item to continue.
                </p>
              </div>
            )}

            <Button
              className="mt-3 w-full bg-gradient-to-r from-gold to-amber-400 text-emerald-950 hover:from-amber-300 hover:to-gold"
              onClick={() => { if (!editLock.current) goCheckout(); }}
              disabled={!quoteQuery.data || quoteQuery.isError || editing || hasMixedRailConflict}
            >
              {t("cart.checkout")} <ArrowRight className="ml-2 h-4 w-4" />
            </Button>

            <div className="mt-3 grid grid-cols-1 gap-2 text-[10px] text-mist sm:grid-cols-3">
              <TrustChip icon={ShieldCheck} label={t("store.cart.securePay")} />
              <TrustChip icon={Truck} label={t("store.cart.trackedShip")} />
              <TrustChip icon={MessageCircle} label={t("store.cart.whatsappCare")} />
            </div>

            {/* T082 — delivery & returns truth (settings-driven, honest fallback). */}
            <TrustRow variant="cart" />
          </div>

          {mode === "sandbox" && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={clearBag}
                disabled={editing}
                className="text-xs text-mist hover:text-rose-400"
              >
                {t("store.cart.clearSandbox")}
              </button>
              <p className="text-[11px] text-amber-200/70">{t("store.cart.sandboxNoCharges")}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TrustChip({ icon: Icon, label }: { icon: any; label: string }) {
  return (
    <div className="flex items-center justify-center gap-1 rounded-full border border-emerald-900/40 bg-black/40 px-2 py-1 text-emerald-200/70">
      <Icon className="h-3 w-3 text-emerald-300/80" />
      <span className="uppercase tracking-[0.16em]">{label}</span>
    </div>
  );
}

function FreeShipBar({
  subtotalCents,
  freeAboveCents,
  currency,
}: {
  subtotalCents: number;
  freeAboveCents: number | null;
  currency: string;
}) {
  const { t } = useI18n();
  if (!freeAboveCents || freeAboveCents <= 0) return null;
  const pct = Math.min(100, Math.round((subtotalCents / freeAboveCents) * 100));
  const reached = subtotalCents >= freeAboveCents;
  const remaining = Math.max(0, freeAboveCents - subtotalCents);
  return (
    <div className="mb-2 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-2.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-emerald-200">
          {reached ? t("store.cart.freeShippingUnlocked") : t("checkout.freeShipping")}
        </span>
        <span className="font-mono text-pearl/70">
          {reached
            ? ""
            : t("store.cart.addMoreForFreeShip", {
                amount: new Intl.NumberFormat("en-MY", { style: "currency", currency }).format(
                  remaining / 100,
                ),
              })}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-onyx">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-gold transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function GwpProgress({
  state,
  currency,
}: {
  state: ReturnType<typeof computeGwpState>;
  currency: string;
}) {
  const { t } = useI18n();
  if (!state.active) return null;
  const { offer, progress_pct, reached, remaining_cents, message } = state;
  return (
    <div
      className={`mt-5 rounded-2xl border p-3 ${
        reached
          ? "border-emerald-400/40 bg-gradient-to-r from-emerald-500/10 via-gold/5 to-transparent"
          : "border-gold/30 bg-gradient-to-r from-gold/10 via-gold/5 to-transparent"
      }`}
      aria-live="polite"
    >
      <div className="flex items-start gap-3 text-pearl">
        <Gift className="mt-0.5 h-4 w-4 text-gold" />
        <div className="flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-gold/80">
            {t("store.cart.freeGiftWithPurchase")}
          </p>
          <p className="mt-0.5 text-[12px] leading-snug">{message}</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-onyx">
            <div
              className={`h-full rounded-full transition-[width] duration-500 ${
                reached
                  ? "bg-gradient-to-r from-emerald-400 to-gold"
                  : "bg-gradient-to-r from-gold to-amber-400"
              }`}
              style={{ width: `${progress_pct}%` }}
            />
          </div>
          {!reached && (
            <p className="mt-1 text-right font-mono text-[10px] text-mist">
              {t("store.cart.amountToGo", { amount: formatMoney(remaining_cents, currency) })}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
