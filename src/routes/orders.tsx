import { createFileRoute, Link } from "@tanstack/react-router";
import { LifeBuoy, Truck, ExternalLink, Crown, Download } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import {useCustomerOrderHistory} from "@/hooks/use-customer-order-history";
import { getStoreWhatsappNumber } from "@/lib/store-settings.functions";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { useAuth } from "@/lib/auth";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { OrderListSkeleton } from "@/components/orders/OrderListSkeleton";
import { ReceiptStatusIndicator } from "@/components/ReceiptStatusIndicator";
import { cancelUnpaidOrder } from "@/lib/order-cancel.functions";
import { OrderTimeline } from "@/components/orders/OrderTimeline";
import { CustomerOrderNotes } from "@/components/orders/CustomerOrderNotes";
import { OrderStatusTrack, isTerminalOrderStatus } from "@/components/orders/OrderStatusTrack";
import { OrderActions, ORDER_ACTIONS_GRID_CLASS } from "@/components/orders/OrderActions";
import { StaffOrderChip } from "@/components/staff/StaffOrderChip";
import { BackButton } from "@/components/navigation/BackButton";
import { summariseShipment } from "@/lib/shipping-carriers";
import { useI18n } from "@/lib/i18n";
import { localizedPartLabel, localizedPartValue } from "@/lib/input-display-i18n";
import { useMembership } from "@/hooks/use-membership";
import { computeCumulativeOrderSavings, formatPriceCents } from "@/lib/store-pricing";
import {
  mayMentionShipping,
  orderHasBoostLine,
  orderHasDownloadLine,
  orderNeedsShipping,
} from "@/lib/store/order-fulfilment";
import { isOrderReviewable, parseReviewRating } from "@/lib/store/order-review-gate";
import { formatOrderRef } from "@/lib/store/order-contact";
import { customerTrackingHref, parcelTrackingVisible } from "@/lib/store/order-shipment-guard";
import { TrackingNumberCopy } from "@/components/orders/TrackingNumberCopy";

import { filterCustomerOrderHistory, type CustomerOrderView } from "@/lib/store/customer-order-views";
import { customerPaymentExplanation, memberSavingsEligibleOrders } from "@/lib/store/customer-order-presentation";
import { orderIsFree } from "@/lib/store/order-free";

export const Route = createFileRoute("/orders")({
  head: () => ({ meta: [{ title: "My Orders — ILWIR" }] }),
  component: OrdersPage,
});

const STATUS_COLOR: Record<string, string> = {
  pending: "text-amber-300",
  pending_review: "text-amber-400",
  paid: "text-emerald-400",
  packed: "text-emerald-400",
  shipped: "text-emerald-400",
  delivered: "text-emerald-400",
  abandoned: "text-amber-300/80",
  failed: "text-rose-400",
  refund_requested: "text-amber-300",
  refunded: "text-mist",
  cancelled: "text-rose-400",
};

const AUTH_CONFIRM_GRACE_MS = 8_000;

/** One order line as the card lists it. */
function renderOrderLine(it: any, currency: string, t: (key: string, vars?: Record<string, string | number>) => string) {
  return (
    <li key={it.id} className="flex justify-between">
      <span>
        {it.quantity} × {it.product_title}
        {it.variant_label ? ` · ${it.variant_label}` : ""}
        {it.customer_input_snapshot?.display?.map((part: any) => (
          <span key={part.id} className="block break-words text-xs text-gold/90">
            {localizedPartLabel(part, t)}: {localizedPartValue(part, t)}
          </span>
        ))}
      </span>
      <span className="text-mist">{formatPriceCents(it.unit_price_cents * it.quantity, currency)}</span>
    </li>
  );
}

function OrdersPage() {
  const { t } = useI18n();
  const search = (() => {
    if (typeof window === "undefined") return { order: undefined, review: undefined, rating: undefined };
    const sp = new URLSearchParams(window.location.search);
    return {
      order: sp.get("order") || undefined,
      review: sp.get("review") || undefined,
      rating: sp.get("rating") || undefined,
    };
  })();
  const [historyView, setHistoryView] = useState<CustomerOrderView>("all");
  const authLapsed = useIsAuthLapsed();
  const { user, authConfirmed, actorRevision } = useAuth();
  // D-055: a guest who never signed in is not "lapsed", so the auth fallback
  // returned [] and the page claimed "You don't have any orders yet". Treat a
  // confirmed signed-out visitor the same as a lapsed session (as /library does).
  const signedOut = authConfirmed && !user;
  const lapsed = authLapsed || signedOut;
  const { tier, isResolved } = useMembership();
  const actor=authConfirmed&&!lapsed?user?.id??null:null;
  const {data,isLoading,isError,refetch}=useCustomerOrderHistory(actor,actorRevision);

  /**
   * The store's WhatsApp order number. It has been editable at
   * /admin/store/settings since the setting shipped, and until now NOTHING
   * outside that editor read it — the owner could set a number no customer
   * could ever see. Fetched ONCE here and handed down, not per card.
   */
  const whatsappFn = useServerFn(getStoreWhatsappNumber);
  const whatsappQuery = useQuery({
    queryKey: ["store-whatsapp-number"],
    queryFn: () => whatsappFn() as any,
    staleTime: 10 * 60_000,
    // Same gate as the orders query: a signed-out visitor sees the restricted
    // state and no order cards, so there is nothing for the number to label.
    enabled: !lapsed && authConfirmed && !!user,
  });
  const whatsappNumber = (whatsappQuery.data as { whatsapp_number?: string | null } | undefined)
    ?.whatsapp_number ?? null;
  /**
   * Review finding MINOR C: this query answers AFTER the virtualized rows have
   * been measured, so the WhatsApp button used to pop into a card whose height
   * was already fixed. The action row is withheld until the question is
   * settled either way — answered, failed, or never asked — and a reservation
   * of the same height holds the space meanwhile, so the card measures once.
   * An error is "settled": the row then renders without the WhatsApp control,
   * which is the correct outcome, not a permanent skeleton.
   */
  const storeContactSettled = whatsappQuery.isFetched || whatsappQuery.isError || !whatsappQuery.isLoading;

  // If the auth client never confirms (unreachable, boot timeout), the query
  // stays disabled; after a grace period offer a retry instead of an endless
  // skeleton (review of 9e195b9c4).
  const [authStuck, setAuthStuck] = useState(false);
  useEffect(() => {
    if (authConfirmed) {
      setAuthStuck(false);
      return;
    }
    const t = setTimeout(() => setAuthStuck(true), AUTH_CONFIRM_GRACE_MS);
    return () => clearTimeout(t);
  }, [authConfirmed]);

  // Auth-lapsed edge case: render the empty state immediately so the loading
  // skeleton doesn't flash for a frame before the redirect/CTA appears.
  if (lapsed) {
    return (
      <div className="mx-auto max-w-2xl pb-[calc(var(--bottom-nav-h)+3rem)]">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
          <BackButton fallbackTo="/profile" />
          <h1 className="font-display text-sm font-bold text-pearl">{t("orders.title")}</h1>
        </div>
        <div className="p-5" data-testid="orders-restricted">
          {authLapsed ? (
            <AuthLapseEmpty />
          ) : (
            <AuthLapseEmpty description={t("orders.signInPrompt")} />
          )}
        </div>
      </div>
    );
  }

  // No answer yet (auth still confirming → query disabled → data undefined)
  // is loading, never "You don't have any orders yet" (live 2026-10-12).
  if (authStuck && data === undefined && !isError) {
    return (
      <div role="alert" data-testid="orders-auth-unconfirmed" className="mx-auto max-w-md p-8 text-center">
        <p className="text-sm text-pearl">We couldn&apos;t confirm your sign-in, so your orders aren&apos;t shown yet.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 rounded-full border border-border/60 px-4 py-2 text-xs font-semibold text-pearl"
        >
          {t("orders.tryAgain")}
        </button>
      </div>
    );
  }
  if (isLoading || (data === undefined && !isError)) return <OrderListSkeleton />;

  if (isError && data === undefined) {
    return (
      <div className="mx-auto max-w-2xl pb-[calc(var(--bottom-nav-h)+3rem)]">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
          <BackButton fallbackTo="/profile" />
          <h1 className="font-display text-sm font-bold text-pearl">{t("orders.title")}</h1>
        </div>
        <div role="alert" data-testid="orders-failed" className="mx-auto max-w-md p-8 text-center">
          <p className="font-display text-base font-bold text-pearl">{t("orders.loadFailed")}</p>
          <p className="mt-2 text-xs text-mist">
            {t("orders.loadFailedBody")}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-gold hover:bg-gold/20"
          >
            {t("orders.tryAgain")}
          </button>
        </div>
      </div>
    );
  }

  const orders = (data ?? []) as any[];
  const visibleOrders = filterCustomerOrderHistory(orders, historyView);
  // A22/A23: only server-labelled live, settled rows with a real recorded
  // member discount may contribute. The existing pricing utility owns the
  // arithmetic; do not count abandoned, sandbox or unverified payment modes.
  const savingsOrders = memberSavingsEligibleOrders(orders);
  const cumulativeSavings =
    savingsOrders.length > 0 && isResolved && (tier === "pro" || tier === "elite")
      ? computeCumulativeOrderSavings(savingsOrders, tier)
      : null;

  return (
    <div
      data-testid={orders.length === 0 ? "orders-empty" : "orders-success"}
      className="mx-auto max-w-4xl pb-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom,0px)+3rem)]"
    >
      <div className="sticky top-0 z-20 flex min-h-16 items-center gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/profile" />
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-gold/90">{t("orders.eyebrow")}</p>
          <h1 className="font-display text-lg font-bold text-pearl">{t("orders.title")}</h1>
        </div>
        <Link
          to="/settings/support/contact"
          className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-card/60 px-3 text-[11px] font-semibold text-pearl transition hover:border-gold/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
        >
          <LifeBuoy className="h-3.5 w-3.5" />
          {t("orders.messageSupport")}
        </Link>
      </div>
      <div className="p-5">
        {orders.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-5 text-center">
            <p className="text-sm text-mist">{t("orders.empty")}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link to="/store" className="inline-flex min-h-11 items-center rounded-lg border border-gold/40 px-4 text-sm text-pearl">
                {t("orders.exploreStore")}
              </Link>
              <Link to="/library" className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm text-pearl">
                {t("orders.myLibrary")}
              </Link>
            </div>
          </div>
        ) : (
          <>
            {cumulativeSavings && (
              <div
                data-testid="orders-cumulative-savings"
                className="mb-4 flex items-center justify-between rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-xs text-amber-200"
              >
                <div className="flex items-center gap-2">
                  <Crown className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                  <span>{cumulativeSavings.label}</span>
                </div>
                <span className="font-mono font-bold text-pearl tabular-nums">
                  {cumulativeSavings.formattedAmount}
                </span>
              </div>
            )}
            <section
              aria-label={t("orders.filtersAria")}
              className="mb-4 space-y-2.5 rounded-2xl border border-border bg-card/80 p-3 backdrop-blur-xl"
            >
              <div
                role="tablist"
                aria-label={t("orders.filterByStatus")}
                data-testid="orders-filter-pills"
                className="flex gap-2 overflow-x-auto pb-1 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {(
                  [
                    { id: "all", label: t("orders.filter.all") },
                    { id: "awaiting_payment", label: t("orders.filter.awaitingPayment") },
                    { id: "active", label: t("orders.filter.active") },
                    { id: "complete", label: t("orders.filter.complete") },
                    { id: "refunds", label: t("orders.filter.refunds") },
                  ] as const
                ).map((tab) => {
                  const count = filterCustomerOrderHistory(orders, tab.id).length;
                  const active = historyView === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setHistoryView(tab.id)}
                      className={`inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                        active
                          ? "border-gold/60 bg-emerald-glow/15 text-pearl shadow-[0_0_16px_-6px_var(--gold)]"
                          : "border-border bg-background/60 text-mist hover:border-gold/35 hover:text-pearl"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                          active ? "bg-gold/20 text-gold" : "bg-card text-mist"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p role="status" className="px-1 text-[11px] text-mist">
                {t("orders.showing", { shown: visibleOrders.length, total: orders.length })}
              </p>
            </section>
            {visibleOrders.length ? <OrdersVirtualList
              orders={visibleOrders}
              whatsappNumber={whatsappNumber}
              storeContactSettled={storeContactSettled}
              deepLinkOrderId={search.order ?? null}
              deepLinkReviewId={search.review ?? null}
              deepLinkRating={parseReviewRating(search.rating)}
            /> : (
              <p role="status" className="rounded-xl border border-border bg-card p-5 text-sm text-mist">
                {t("orders.noneInStatus")}
              </p>
            )}
            {/* T023 — digital purchases live in the library, not in an order row. */}
            <Link
              to="/library"
              className="mt-4 flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-border bg-card text-sm font-medium text-pearl"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t("orders.myDownloads")}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Inert placeholder for the action row while the store-contact query is
 * unanswered: the SAME grid with the SAME number of cells as the settled
 * `OrderActions` row, so the card measures identically before and after.
 * Spans, never links or buttons (aria-hidden on the row): nothing focusable
 * may appear and then move. Pixel result UNVERIFIED until a real 375px browser.
 */
function OrderActionsReservation({
  status,
  hasDownload,
  whatsappConfigured,
  isFree = false,
  totalCents,
  canContinueCheckout = false,
  hasReviewable = false,
}: {
  status: string;
  hasDownload: boolean;
  whatsappConfigured: boolean;
  isFree?: boolean;
  totalCents?: number;
  canContinueCheckout?: boolean;
  hasReviewable?: boolean;
}) {
  const settled = ["paid", "packed", "shipped", "delivered"].includes(status);
  const cells: string[] = [];
  if (canContinueCheckout && status === "pending" && !isFree) cells.push("continue");
  if (hasDownload && settled) cells.push("download");
  if (!isFree) cells.push("whatsapp");
  cells.push("support");
  if (settled && hasReviewable) cells.push("review");
  if (settled && !isFree && (totalCents === undefined || totalCents > 0)) cells.push("refund");
  return (
    <div
      data-testid="order-actions-pending"
      aria-hidden="true"
      className={ORDER_ACTIONS_GRID_CLASS}
    >
      {cells.map((c) => (
        <span key={c} className={c === "continue" ? "col-span-2 h-9" : "h-9"} />
      ))}
    </div>
  );
}

/**
 * Virtualized order list — only the rows currently in the viewport (plus
 * a small overscan) render, so scrolling stays smooth on slower devices
 * even with hundreds of orders in memory.
 */
function OrdersVirtualList({
  orders,
  whatsappNumber,
  storeContactSettled,
  deepLinkOrderId = null,
  deepLinkReviewId = null,
  deepLinkRating = null,
}: {
  orders: any[];
  whatsappNumber: string | null;
  storeContactSettled: boolean;
  deepLinkOrderId?: string | null;
  deepLinkReviewId?: string | null;
  deepLinkRating?: number | null;
}) {
  const { t, locale } = useI18n();
  const parentRef = useRef<HTMLDivElement | null>(null);
  const virtualizer = useWindowVirtualizer({
    count: orders.length,
    estimateSize: () => 260, // px — card now carries a status track + action row
    overscan: 4,
    scrollMargin: parentRef.current?.offsetTop ?? 0,
    measureElement: (el) => el.getBoundingClientRect().height,
  });

  const items = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const scrollMargin = virtualizer.options.scrollMargin;

  return (
    <div
      ref={parentRef}
      role="region"
      className="relative mt-5"
      style={{ height: totalSize }}
      data-orders-virtual-list
      aria-label={t("orders.listAria", { count: orders.length })}
    >
      {items.map((vi) => {
        const o = orders[vi.index];
        if (!o) return null;
        // Phase E: a quote line's `product_kind` is the INVENTORY projection
        // (`physical | power_up`), so a PDF reads as `power_up` there too.
        // Fulfilment truth lives on `delivery_method` — see
        // src/lib/store/order-fulfilment.ts, which asks the same resolver the
        // MONEY quote asked. Reading the kind here would have shown a parcel
        // track to someone who bought a download.
        //
        // `quote_lines` is the server-reduced snapshot (orders.functions.ts
        // `quoteLinesForCard`), not the raw `commerce_quote`.
        const quoteLines = o.quote_lines;
        const hasDownload = orderHasDownloadLine(quoteLines);
        const ships = orderNeedsShipping(quoteLines);
        // A mixed order follows the parcel: the box is the long pole, and the
        // Download action is offered alongside it regardless.
        //
        // The last two branches are the ones that matter after Task 1's fix
        // round. `mayMentionShipping` is true when NO usable quote exists — a
        // pre-quote order, which predates digital products here, so the parcel
        // journey is the honest default and is also what these rendered before
        // Phase E. It is FALSE for a line that declared a delivery atom the
        // resolver rejected (`indeterminate`): the money quote charged nothing
        // for carriage, so a parcel journey would promise a delivery the
        // customer never paid for. That order gets the `unknown` track, which
        // claims only the payment states it can prove.
        // A15/A23: a competition-only or historical entitlement ledger row
        // with zero merchandise lines is not a parcel. Fail closed even when
        // legacy quote data is missing (the old fallback assumed shipping).
        const hasMerchandiseItems = (o.order_items ?? []).length > 0;
        const orderTrack = !hasMerchandiseItems
          ? "unknown"
          : ships
          ? "shipping"
          : hasDownload
            ? "download"
            : orderHasBoostLine(quoteLines)
              ? "unlock"
              : mayMentionShipping(quoteLines)
                ? "shipping"
                : "unknown";
        const orderRef = formatOrderRef(o.id);
        const isFree = orderIsFree(o);
        const expiresMs = typeof o.reservation_expires_at === "string" ? Date.parse(o.reservation_expires_at) : NaN;
        const holdExpired = Boolean(o.reservation_released) || (Number.isFinite(expiresMs) && expiresMs <= Date.now());
        const holdMinutesLeft = Number.isFinite(expiresMs) && expiresMs > Date.now()
          ? Math.max(1, Math.ceil((expiresMs - Date.now()) / 60_000))
          : null;
        const canContinueCheckout = o.status === "pending" && !isFree && (o.total_cents ?? 0) > 0 && !holdExpired;
        const discountRows: Array<{ label: string; cents: number }> = [];
        if ((o.signup_discount_cents ?? 0) > 0) {
          discountRows.push({
            label: o.signup_discount_pct
              ? t("orders.discount.welcomePct", { pct: o.signup_discount_pct })
              : t("orders.discount.welcome"),
            cents: o.signup_discount_cents,
          });
        }
        if ((o.member_discount_cents ?? 0) > 0) {
          const tierName = o.member_tier_snapshot === "elite" ? "Elite" : o.member_tier_snapshot === "pro" ? "Pro" : "Member";
          discountRows.push({
            label: o.member_discount_pct
              ? t("orders.discount.tierPct", { tier: tierName, pct: o.member_discount_pct })
              : t("orders.discount.tier", { tier: tierName }),
            cents: o.member_discount_cents,
          });
        }
        if ((o.bundle_discount_cents ?? 0) > 0) {
          discountRows.push({ label: t("orders.discount.bundle"), cents: o.bundle_discount_cents });
        }
        if ((o.volume_discount_cents ?? 0) > 0) {
          discountRows.push({ label: t("orders.discount.volume"), cents: o.volume_discount_cents });
        }
        if ((o.reward_amount_cents ?? 0) > 0) {
          discountRows.push({
            label: o.reward_code ? t("orders.discount.promoCode", { code: o.reward_code }) : t("orders.discount.promo"),
            cents: o.reward_amount_cents,
          });
        }
        // C2-02: each line's own delivery (set by the server from its quote line).
        // A line with no delivery read is neither parcel nor digital, so it makes
        // no shipping or download claim.
        const parcelPossible = hasMerchandiseItems && mayMentionShipping(quoteLines);
        const items: any[] = o.order_items ?? [];
        const parcelItems = items.filter((it) => it.fulfilment === "shipping");
        const otherItems = items.filter((it) => it.fulfilment !== "shipping");
        const splitByLine = parcelItems.length > 0 && otherItems.length > 0;
        return (
          <div
            key={o.id}
            data-index={vi.index}
            ref={virtualizer.measureElement}
            className="absolute inset-x-0 pb-3"
            style={{
              transform: `translateY(${vi.start - scrollMargin}px)`,
              contentVisibility: "auto",
              containIntrinsicSize: "260px",
            }}
          >
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                {/* A bare 8-char id fragment read as debug output. `#A099BD6D`
                    is something a customer can quote down the phone. */}
                <div className="min-w-0">
                  <p className="font-mono text-xs tracking-wider text-mist">
                    <span dir="ltr" className="[unicode-bidi:isolate]">{orderRef}</span>
                  </p>
                  {o.created_at && (
                    <p className="mt-0.5 text-[11px] text-mist/80">
                      {new Date(o.created_at).toLocaleString(locale, {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </p>
                  )}
                </div>
                {/* A terminal order states itself once, in the chip below —
                    printing "CANCELLED" twice is noise, not emphasis. */}
                {isTerminalOrderStatus(o.status) ? null : isFree && o.status === "paid" ? (
                  <p
                    data-testid="order-free-claim-badge"
                    className="rounded-full border border-emerald-glow/35 bg-emerald-glow/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
                  >
                    {t("hk.freeClaim")}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                    {o.status === "pending" && holdMinutesLeft !== null && !holdExpired ? (
                      <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-amber-200">
                        Hold: {holdMinutesLeft}m left
                      </span>
                    ) : o.status === "pending" && holdExpired ? (
                      <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-rose-300">{t("orders.holdExpired")}</span>
                    ) : null}
                    <p
                      className={`shrink-0 whitespace-nowrap text-[11px] font-bold uppercase tracking-[0.2em] ${
                        STATUS_COLOR[o.status] ?? "text-mist"
                      }`}
                    >
                      {o.status === "pending" ? "AWAITING PAYMENT" : o.status.replace("_", " ")}
                    </p>
                  </div>
                )}
              </div>
              <OrderStatusTrack status={o.status} track={orderTrack} orderRef={orderRef} isFree={isFree} />
              <p data-testid="order-payment-explanation" className="mt-2 text-xs leading-relaxed text-mist">
                {customerPaymentExplanation(o, t)}
              </p>
              {o.status === "abandoned" && (
                <div className="mt-3">
                  <Link
                    to="/store"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-gold/45 bg-gold/10 px-4 text-xs font-semibold text-gold transition hover:bg-gold/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  >
                    {t("orders.expiredShopAgain")}
                  </Link>
                </div>
              )}
              {o.status === "pending_review" || o.status === "pending" ? (
                <div className="mt-3 space-y-3">
                  <ReceiptStatusIndicator orderId={o.id} />
                  {/* A customer who abandons a checkout had no way to close the
                      order themselves, and their account kept saying an order
                      was in motion. Unpaid and unfulfilled only. */}
                  <CancelUnpaidOrderButton orderId={o.id} />
                </div>
              ) : null}
              {/* Where the parcel is. The list showed "SHIPPED" and nothing
                  else, so a customer had no way to find their own tracking
                  number inside the app they bought from. */}
              {(() => {
                // C2-02: a courier card needs a physical line AND a tracking
                // number. A digital-only order never shows one.
                if (!hasMerchandiseItems ||
                    !parcelTrackingVisible({ quoteLines, trackingNumber: o.tracking_number })) return null;
                const shipment = summariseShipment(o as any);
                // The TRACK link only for a valid https courier page. Otherwise the
                // number is shown with a copy control, never a dead or unsafe link.
                const trackHref = customerTrackingHref(shipment.trackingUrl);
                return (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-background/40 px-3 py-2">
                    <Truck className="h-3.5 w-3.5 shrink-0 text-emerald-glow" strokeWidth={2.2} />
                    <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-mist">
                      {shipment.label ?? o.tracking_number}
                    </span>
                    {trackHref ? (
                      <a
                        href={trackHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t("orders.trackAria", { ref: orderRef })}
                        className="ml-auto inline-flex items-center gap-1 rounded-full border border-emerald-glow/35 bg-emerald-glow/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      >
                        Track
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <TrackingNumberCopy value={(o.tracking_number as string).trim()} orderRef={orderRef} />
                    )}
                  </div>
                );
              })()}
              {/* C2-02: a mixed order lists its parcel lines and its digital
                  lines in two sections, so neither reads as the other. A single-kind
                  order keeps one plain list. */}
              {splitByLine ? (
                <div className="mt-2 space-y-3">
                  <section aria-label={t("orders.parcelItems")}>
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-mist">{t("orders.parcelItems")}</p>
                    <ul className="mt-1 space-y-1 text-sm text-pearl">
                      {parcelItems.map((it: any) => renderOrderLine(it, o.currency, t))}
                    </ul>
                  </section>
                  <section aria-label={t("orders.digitalItems")}>
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-mist">{t("orders.digitalItems")}</p>
                    <ul className="mt-1 space-y-1 text-sm text-pearl">
                      {otherItems.map((it: any) => renderOrderLine(it, o.currency, t))}
                    </ul>
                  </section>
                </div>
              ) : (
                <ul className="mt-2 space-y-1 text-sm text-pearl">
                  {items.map((it: any) => renderOrderLine(it, o.currency, t))}
                </ul>
              )}
              {!isFree && (discountRows.length > 0 || (o.shipping_cents ?? 0) > 0 || (o.member_shipping_discount_cents ?? 0) > 0) ? (
                <div className="mt-2 space-y-1 border-t border-border/60 pt-2 text-xs">
                  {discountRows.map((d) => (
                    <div key={d.label} className="flex justify-between text-emerald-glow">
                      <span>{d.label}</span>
                      <span>−{formatPriceCents(d.cents, o.currency)}</span>
                    </div>
                  ))}
                  {(o.member_shipping_discount_cents ?? 0) > 0 && (o.shipping_cents ?? 0) === 0 ? (
                    <div className="flex justify-between text-gold">
                      <span>{t("cart.shipping")}</span>
                      <span>{t("orders.freeEliteShipping")}</span>
                    </div>
                  ) : (o.shipping_cents ?? 0) > 0 ? (
                    <div className="flex justify-between text-mist">
                      <span>{t("cart.shipping")}</span>
                      <span>{formatPriceCents(o.shipping_cents, o.currency)}</span>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="mt-2 flex justify-between border-t border-border pt-2">
                <span className="text-xs text-mist">{t("orders.total")}</span>
                <span className="font-bold text-pearl">
                  {isFree ? `Free (${formatPriceCents(0, o.currency)})` : formatPriceCents(o.total_cents, o.currency)}
                </span>
              </div>
              {/* Do not advertise a QR/passcode that does not exist in
                  this order list. The authorized Library owns actual digital
                  entitlements and one-use download tickets. */}
              {storeContactSettled ? (
                <OrderActions
                  orderId={o.id}
                  orderRef={orderRef}
                  status={o.status}
                  hasDownload={hasDownload}
                  whatsappNumber={whatsappNumber}
                  isFree={isFree}
                  totalCents={o.total_cents}
                  canContinueCheckout={canContinueCheckout}
                  reviewableProducts={o.reviewable_products ?? []}
                  needsShipping={ships}
                  autoOpenReviewProductId={
                    deepLinkOrderId && deepLinkOrderId === o.id &&
                    isOrderReviewable({ status: o.status, isFree, hasDownload, needsShipping: ships })
                      ? deepLinkReviewId
                      : null
                  }
                  autoOpenReviewRating={deepLinkOrderId && deepLinkOrderId === o.id ? deepLinkRating : null}
                />
              ) : (
                // Same grid, same cell count as the settled row below: the
                // card measures identically before the number query answers.
                // Cells are inert spans (aria-hidden on the row, no links or
                // buttons) so nothing shifts or becomes focusable mid-load.
                <OrderActionsReservation
                  status={o.status}
                  hasDownload={hasDownload}
                  whatsappConfigured={whatsappNumber != null}
                  isFree={isFree}
                  totalCents={o.total_cents}
                  canContinueCheckout={canContinueCheckout}
                  hasReviewable={
                    (o.reviewable_products?.length ?? 0) > 0 &&
                    isOrderReviewable({ status: o.status, isFree, hasDownload, needsShipping: ships })
                  }
                />
              )}
              <details className="mt-3 rounded-lg border border-border/80 bg-background/30 px-3 py-2">
                <summary className="min-h-11 cursor-pointer text-xs font-semibold leading-[44px] text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
                  {isFree ? t("hk.claimDetails") : t("hk.payHistory")}
                </summary>
                <OrderTimeline orderId={o.id} parcel={parcelPossible} />
              </details>
              <CustomerOrderNotes orderId={o.id} />
              <StaffOrderChip orderId={o.id} />
            </div>
          </div>
        );
      })}
    </div>
  );
}


function CancelUnpaidOrderButton({ orderId }: { orderId: string }) {
  const cancel = useServerFn(cancelUnpaidOrder);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  if (state === "done") {
    return (
      <p className="text-xs font-semibold text-emerald-glow">
        Order cancelled. Nothing was charged.
      </p>
    );
  }

  return (
    <div>
      <button
        type="button"
        disabled={state === "busy"}
        onClick={async () => {
          const ok = window.confirm(
            "Cancel this order? Nothing has been charged, and the items go back on sale.",
          );
          if (!ok) return;
          setState("busy");
          setMessage(null);
          try {
            const res = await cancel({ data: { orderId } });
            if (res?.ok) {
              setState("done");
              window.setTimeout(() => window.location.reload(), 900);
              return;
            }
            setState("error");
            setMessage(
              res?.error === "not_cancellable"
                ? "This order can no longer be cancelled here. Ask support and we will sort it."
                : "That did not work. Try again, or ask support.",
            );
          } catch {
            setState("error");
            setMessage("That did not work. Try again, or ask support.");
          }
        }}
        className="inline-flex min-h-11 items-center rounded-full border border-rose-400/40 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-60"
      >
        {state === "busy" ? "Cancelling…" : "Cancel order"}
      </button>
      {message ? <p className="mt-1 text-xs text-rose-300">{message}</p> : null}
    </div>
  );
}
