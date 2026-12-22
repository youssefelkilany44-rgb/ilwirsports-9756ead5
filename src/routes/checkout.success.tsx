import { ShareClaimCard } from "@/components/store/ShareClaimCard";
import { FreeRewardReceiptCard } from "@/components/store/FreeRewardReceiptCard";
import { confirmedFreeClaimOrderId } from "@/lib/store/free-reward-receipt-presentation";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { orderPaymentMode } from "@/lib/payment-mode";
import { Mail, Crown, Zap, CheckCircle2, Download, ArrowRight, Star } from "lucide-react";
import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { PremiumButton } from "@/components/ui/ilwir";
import { ReceiptStatusIndicator } from "@/components/ReceiptStatusIndicator";
import { getOrderByToken, resendGuestSignInLink } from "@/lib/guest-checkout.functions";
import { listGuestOrderDownloads } from "@/lib/store/library.functions";
import { requireGuestDownloadItems } from "@/lib/store/digital-journey-evidence";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { getOrderReceiptStatus } from "@/lib/payment-debug.functions";
import { trackPurchase, type PurchaseClaimer } from "@/lib/commerce-events";
import { catalogItemIdFromQuote } from "@/lib/store-catalog-event-id";
import { claimPurchaseEmission } from "@/lib/commerce-events.functions";
import { useMembership } from "@/hooks/use-membership";
import { computeMembershipUpsell, formatPriceCents, memberDiscountPct, TIER_LABEL } from "@/lib/store-pricing";
import { CommerceQuoteSummary } from "@/components/store/CommerceQuoteSummary";
import { DigitalDeliveryCard } from "@/components/store/DigitalDeliveryCard";
import { OrderRefundAppealModal } from "@/components/orders/OrderRefundAppealModal";
import {
  PostPurchaseSuggestionsRail,
  pickPostPurchaseSuggestions,
  type SuggestionProduct,
} from "@/components/store/PostPurchaseSuggestions";
import { listProducts } from "@/lib/store.functions";
import {
  mayMentionShipping,
  orderHasBoostLine,
  orderHasDownloadLine,
  isSimpleFreeDownloadReceipt,
  type QuoteLineLike,
} from "@/lib/store/order-fulfilment";
import type { HashedCommerceQuote } from "@/lib/commerce-quote";
import type { ProductCustomizationSnapshot } from "@/lib/product-personalization";
import { usePaidOrderBoostSync } from "@/components/store/BoostBanner";
import { useAuth } from "@/lib/auth";
import { clearGuestBag } from "@/lib/guest-bag";
import {useIsAuthLapsed} from "@/lib/auth-lapse";
import {authBoot} from "@/lib/auth-boot";
import {customerReadKey,readForCustomer} from "@/lib/store/customer-read-scope";
import {useCustomerCommerceRealtime} from "@/hooks/use-customer-commerce-realtime";
import { useI18n } from "@/lib/i18n";
import { localizedPartLabel, localizedPartValue } from "@/lib/input-display-i18n";
import { isPaidFulfillmentStatus } from "@/lib/store/order-status";

export const Route = createFileRoute("/checkout/success")({
  validateSearch: (s) =>
    z
      .object({
        order_id: z.string().optional(),
        token: z.string().uuid().optional(),
        reference: z.string().optional(),
        status: z.string().optional(),
      })
      .parse(s),
  head: () => ({
    meta: [
      { title: "Order Confirmed | ILWIR SPORTS" },
      {
        name: "description",
        content: "Your order has been confirmed. Thank you for shopping with ILWIR SPORTS.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "OrderConfirmation",
          name: "ILWIR SPORTS Order Confirmation",
          url: "https://ilwirsports.app/checkout/success",
          merchant: {
            "@type": "Organization",
            name: "ILWIR SPORTS",
            url: "https://ilwirsports.app",
          },
        }),
      },
    ],
  }),
  component: SuccessPage,
});

type PurchaseItem = {
  id?: string;
  variant_id?: string;
  product_title?: string;
  variant_label?: string;
  unit_price_cents?: number;
  quantity?: number;
  customer_input_snapshot?: ProductCustomizationSnapshot | null;
};

type PurchaseOrder = {
  commerce_quote?: HashedCommerceQuote | null;
  /** Server-derived fulfilment truth for an order with no quote (a free claim). */
  fulfilment_lines?: QuoteLineLike[] | null;
  payment_mode?: string | null;
  payment_status?: string | null;
  status?: string | null;
  total_cents?: number | null;
  currency?: string | null;
  guest_email?: string | null;
  order_items?: PurchaseItem[] | null;
};

/**
 * Phase E — the honest "what happens next" clause for a PAID order.
 *
 * Both receipt views (signed-in and the guest token view) shared one sentence,
 * "Your order is on its way.", for every paid order. That is a parcel promise,
 * and the live PDF buyer read it. This is the screen's counterpart to the
 * three-way sentence in `order-receipt.tsx`: name the real destination.
 *
 * `downloadsAt` exists because the two views deliver files differently — a
 * signed-in buyer has /library, a guest has the download links rendered on the
 * receipt itself and cannot reach /library without signing in.
 *
 * A pre-quote order (no usable lines) keeps the parcel sentence: see
 * `mayMentionShipping`.
 */
export function paidFulfilmentClause(
  lines: readonly QuoteLineLike[] | null | undefined,
  downloadsAt: "library" | "receipt",
): string {
  if (mayMentionShipping(lines)) return orderHasDownloadLine(lines)
    ? "Your order is on its way. Check your current downloads " + (downloadsAt === "library" ? "in your library." : "on this receipt.")
    : "Your order is on its way.";
  if (orderHasDownloadLine(lines)) {
    return downloadsAt === "library"
      ? "Check your current download availability in your library."
      : "Check your current download availability on this receipt.";
  }
  if (orderHasBoostLine(lines)) return "It's applied to your ILWIR account.";
  // event_access / none, or a line whose atom the resolver refused: confirm the
  // order and promise nothing we cannot name.
  return "Your order is confirmed.";
}

/**
 * Locale-aware twin of paidFulfilmentClause: returns the receipt-domain i18n
 * key whose English text matches paidFulfilmentClause exactly, so call sites
 * can render t(key) in any locale without changing English output.
 */
export function paidFulfilmentClauseKey(
  lines: readonly QuoteLineLike[] | null | undefined,
  downloadsAt: "library" | "receipt",
): string {
  if (mayMentionShipping(lines)) return orderHasDownloadLine(lines)
    ? (downloadsAt === "library" ? "rc.fulfil.parcelLibrary" : "rc.fulfil.parcelReceipt")
    : "rc.fulfil.parcel";
  if (orderHasDownloadLine(lines)) {
    return downloadsAt === "library" ? "rc.fulfil.downloadsLibrary" : "rc.fulfil.downloadsReceipt";
  }
  if (orderHasBoostLine(lines)) return "rc.fulfil.boost";
  return "rc.fulfil.confirmed";
}

/**
 * Phase E Task 3 — the ONE place both receipt views get their fulfilment lines.
 *
 * The quote is the snapshot the customer was charged against, so its lines win
 * whenever it has any. A free claim writes no quote; for that order the server
 * returns `fulfilment_lines`, derived from the catalogue kind through the same
 * `resolveCapabilities` the quote uses. Without this fallback every predicate
 * kept its legacy parcel default and a PDF claimer read "on its way".
 *
 * Only the predicates read this. `CommerceQuoteSummary` stays gated on a real
 * `commerce_quote` — there is no money breakdown to derive for an MYR 0 claim.
 */
export function receiptFulfilmentLines(
  order:
    | {
        commerce_quote?: { lines?: readonly QuoteLineLike[] | null } | null;
        fulfilment_lines?: readonly QuoteLineLike[] | null;
      }
    | null
    | undefined,
): readonly QuoteLineLike[] | null | undefined {
  const quoteLines = order?.commerce_quote?.lines;
  if (Array.isArray(quoteLines) && quoteLines.length > 0) return quoteLines;
  return order?.fulfilment_lines ?? quoteLines;
}

/** How many catalogue rows to read so three survive the honesty filters. */
const POST_PURCHASE_CANDIDATE_LIMIT = 12;

/**
 * Phase E Task 3 — "Complete the kit" on a paid download receipt, shared by
 * both views. The catalogue read only fires when `enabled`, so a parcel order
 * never pays for it; items already in this order are excluded by variant id and
 * frozen title (order_items carries no product_id).
 */
function PostPurchaseRail({ enabled, items }: { enabled: boolean; items: PurchaseItem[] | null | undefined }) {
  const { t } = useI18n();
  const fetchProducts = useServerFn(listProducts);
  const { data } = useQuery({
    queryKey: ["post-purchase-suggestions"],
    enabled,
    queryFn: () => fetchProducts({ data: { limit: POST_PURCHASE_CANDIDATE_LIMIT } }),
    staleTime: 5 * 60_000,
  });
  if (!enabled) return null;
  const picked = pickPostPurchaseSuggestions(data as SuggestionProduct[] | undefined, {
    preferredDelivery: "download",
    variantIds: (items ?? []).map((item) => item.variant_id ?? "").filter(Boolean),
    titles: (items ?? []).map((item) => item.product_title ?? "").filter(Boolean),
  });
  return <PostPurchaseSuggestionsRail products={picked} heading={t("rc.exploreMore")} eyebrow={t("rc.youMayLike")} />;
}

export function OrderItemsSummary({ items, currency }: { items: PurchaseItem[] | null | undefined; currency: string }) {
  const { t } = useI18n();
  if (!items?.length) return null;
  return <section aria-label={t("rc.orderItems")} className="border-y border-border py-3 text-sm">
    {items.map((item, index) => <div key={item.id ?? index} className="flex justify-between gap-4 py-2">
      <div className="min-w-0">
        <p className="font-semibold text-pearl">{item.product_title ?? t("rc.item")} x {item.quantity ?? 1}</p>
        {item.variant_label && <p className="text-xs text-mist">{item.variant_label}</p>}
        {item.customer_input_snapshot?.display?.map((part) =>
          <p key={part.id} className="break-words text-xs text-gold/90">{localizedPartLabel(part, t)}: {localizedPartValue(part, t)}</p>)}
      </div>
      <span className="shrink-0 tabular-nums text-pearl">
        {formatPriceCents((item.unit_price_cents ?? 0) * (item.quantity ?? 1), currency)}
      </span>
    </div>)}
  </section>;
}

/**
 * Spec 028 T108 — the paid digital hand-off.
 *
 * The receipt payload carries no entitlement id, asset URL or digital type, so
 * this card promises only what is true: the files are in the library, and the
 * receipt goes to the address on the order. It replaces the bare "Download now"
 * button and keeps that button's test id, label and destination.
 */
function DigitalAccessCard({
  email,
  onOpen,
}: {
  email: string | null;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  return (
    <section
      data-testid="digital-access-card"
      className="overflow-hidden rounded-2xl border border-emerald-500/40 bg-card"
    >
      <div className="flex items-start gap-3 border-b border-emerald-500/20 bg-emerald-500/[0.07] p-4">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-black">
          <CheckCircle2 className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-pearl">Digital access ready</h2>
          <p className="mt-0.5 text-xs text-mist">
            Your files live in your library — open it on any device.
          </p>
        </div>
      </div>
      <div className="space-y-3 p-4">
        <button
          type="button"
          data-testid="receipt-download-now"
          onClick={onOpen}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-black transition hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 motion-reduce:transition-none"
        >
          <span className="flex items-center gap-2">
            <Download className="size-4" aria-hidden />
            {t("rc.openLibrary")}
          </span>
          <ArrowRight className="size-4" aria-hidden />
        </button>
        {email && (
          <p className="flex items-center gap-2 text-[11px] text-mist">
            <Mail className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">Receipt email: {email}.</span>
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * R140: Normal-flow, theme-aware (Night + Day) confirmation shell replacing the
 * fixed z-[120] CompletionScene overlay on /checkout/success. Prevents dead scroll
 * space, preserves site navigation, and adapts cleanly from 375px to desktop.
 */
function ConfirmationShell({
  tone,
  eyebrow,
  title,
  subtitle,
  children,
  aside,
}: {
  tone: "gold" | "emerald";
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  const accentRing =
    tone === "gold"
      ? "border-amber-400/40 bg-amber-500/15 text-gold"
      : "border-emerald-500/40 bg-emerald-500/15 text-emerald-400";
  return (
    <main
      data-testid="checkout-confirmation-shell"
      className="min-h-[calc(100dvh-4rem)] w-full bg-background px-4 py-8 text-foreground sm:px-6 lg:py-12"
    >
      <div className="mx-auto w-full max-w-5xl">
        <header className="mb-6 flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
          <div
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl border ${accentRing}`}
          >
            <DiamondIcon className="h-6 w-6" aria-hidden />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">
              {eyebrow}
            </p>
            <h1 className="mt-0.5 font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {title}
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
          </div>
        </header>

        {aside ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            <div className="space-y-4 lg:col-span-7">{children}</div>
            <aside className="space-y-4 lg:col-span-5">{aside}</aside>
          </div>
        ) : (
          <div className="mx-auto max-w-xl space-y-4">{children}</div>
        )}
      </div>
    </main>
  );
}

function SuccessPage() {
  const { order_id, token } = Route.useSearch();
  const nav = useNavigate();
  const { t } = useI18n();
  const { tier, isResolved } = useMembership();
  const getReceiptStatus = useServerFn(getOrderReceiptStatus);

  // R140: If a payment provider returns inside a nested iframe, break out cleanly
  // to the top-level window so the full receipt page renders outside the modal.
  useEffect(() => {
    try {
      if (typeof window !== "undefined" && window.top && window.top !== window.self) {
        window.top.location.href = window.location.href;
      }
    } catch {
      // Cross-origin frame — safe no-op.
    }
  }, []);

  // Guest receipt: signed-token read, no auth required.
  const fetchByToken = useServerFn(getOrderByToken);
  const isGuestView = !!(order_id && token);
  const guestOrder = useQuery({
    queryKey: ["guest-order", order_id, token],
    enabled: isGuestView,
    queryFn: () => fetchByToken({ data: { order_id: order_id!, token: token! } }),
    staleTime: 60_000,
    // Spec 017 D-05: getOrderByToken THROWS "Order not found" / "This receipt
    // link has expired." for a forged or stale token. Don't retry those, and
    // only keep polling (for payment status) once a receipt actually loaded —
    // the old unconditional 6 s refetch kept resetting the query to pending,
    // so the page said "Loading your receipt…" forever.
    refetchInterval: q => {
      const receipt=q.state.data;
      return isGuestView&&receipt?.has_payment_attempt&&["pending","pending_review"].includes(String(receipt.status))?6_000:false;
    },
    refetchIntervalInBackground:false,refetchOnWindowFocus:"always",refetchOnReconnect:"always",
    retry: (count, err) => !isTerminalReceiptError(err) && count < 1,
    throwOnError: false,
    // P0-1 (spec 021 §4): a forged or stale receipt link is a *user* condition,
    // not a production incident — the page already renders the "Receipt not
    // found" state below. Opting into local handling stops the query cache from
    // also writing "Order not found" into client_errors, where it had 14
    // occurrences and was last seen 2026-10-20.
    meta: { errorHandledLocally: true },
  });
  // D-04: no token AND no session → the receipt read can only 401. Don't fire
  // it; show the "open your receipt link or sign in" state instead.
  const {user,authConfirmed,actorRevision}=useAuth();
  const lapsed=useIsAuthLapsed();
  const actor=!isGuestView&&authConfirmed&&!lapsed?user?.id??null:null;
  useCustomerCommerceRealtime(actor,actorRevision);
  const needsSignIn = !isGuestView && !!order_id && authConfirmed && !user;
  const signedInReceipt = useQuery({
    queryKey: customerReadKey("purchase-receipt",actor,actorRevision,order_id??""),
    enabled:!!order_id&&!!actor,
    queryFn:({signal})=>readForCustomer({actor,revision:actorRevision,signal,current:()=>authBoot.getState(),read:transport=>getReceiptStatus({data:{order_id:order_id!},...transport})}),
    // R140: Bounded adaptive polling while pending/pending_review alongside realtime
    // so settled webhook updates reflect within ~3s even if WebSocket reconnects.
    refetchInterval: (q) => {
      const receipt = q.state.data as PurchaseOrder | undefined;
      if (!receipt) return false;
      const st = String(receipt.payment_status ?? receipt.status ?? "").toLowerCase();
      return st === "pending" || st === "pending_review" ? 3_000 : false;
    },
    refetchIntervalInBackground: false,
    refetchOnWindowFocus:"always",refetchOnReconnect:"always",
    retry: 1,
  });

  const purchaseOrder = (isGuestView ? guestOrder.data : signedInReceipt.data) as
    | PurchaseOrder
    | undefined;

  // T-014-070: the server is the dedupe authority for the money event. The
  // browser guard in commerce-events.ts stays as a cheap first line, but this
  // is what stops a cleared sessionStorage, a second tab, a second browser or a
  // second device from re-emitting the same purchase into GA4.
  const claimEmission = useServerFn(claimPurchaseEmission);
  const claimPurchase: PurchaseClaimer = async (orderId) => {
    try {
      // RISK-E: the server claim requires order visibility (signed-in owner
      // or guest_token proof, forwarded here). A refusal (claimed:false)
      // means "do not emit": emitting without the server claim re-opens the
      // double-count the claim exists to close, and the refusal itself must
      // not leak paid-state. The catch arm below is transport failure only
      // (the request may or may not have reached the server); only a positive
      // claim can authorize emission to avoid duplicate Purchase events.
      const res = await claimEmission({
        data: { order_id: orderId, ...(token ? { guest_token: token } : {}) },
      });
      return res?.claimed === true;
    } catch {
      // Receipt navigation is independent of analytics. Without a positive
      // server claim there is no safe cross-device Purchase emission.
      return false;
    }
  };

  // A guest who has actually paid must not come back to a line saved in this
  // browser: the bag they were shown is now an order. Cleared only once a paid
  // receipt has loaded - never on a bare visit to this URL, and never after a
  // failed payment, where the saved line is still the shopper's bag.
  useEffect(() => {
    if (!order_id || !purchaseOrder) return;
    const status = String(purchaseOrder.payment_status ?? purchaseOrder.status ?? "").toLowerCase();
    if (status !== "paid" && status !== "succeeded") return;
    // Explicit sandbox payments never count as live ad or GA4 purchases.
    if (orderPaymentMode(purchaseOrder) === "sandbox") return;
    clearGuestBag();
    // A historical order without authoritative variant-to-product mapping
    // cannot claim an attributed Purchase with invented catalog identifiers.
    // Do not consume the server event claim if any item is unaddressable.
    const catalogItems = (purchaseOrder.order_items ?? []).map((item) => {
      const itemId = catalogItemIdFromQuote(item.variant_id, purchaseOrder.commerce_quote?.lines);
      return itemId ? {
        item_id: itemId,
        item_name: item.product_title ?? "Item",
        price: Number(item.unit_price_cents ?? 0) / 100,
        quantity: Number(item.quantity ?? 1),
        currency: purchaseOrder.currency ?? "MYR",
      } : null;
    });
    if (!catalogItems.length || catalogItems.some((item) => item === null)) return;
    void trackPurchase(
      {
        transaction_id: order_id,
        value: Number(purchaseOrder.total_cents ?? 0) / 100,
        currency: purchaseOrder.currency ?? "MYR",
        items: catalogItems.filter((item) => item !== null),
      },
      claimPurchase,
    );
    // `claimPurchase` is recreated each render but only calls the server; it is
    // deliberately not a dependency, or the effect would refire on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order_id, purchaseOrder]);

  // A confirmed paid order may have granted an additive XP boost (Power-Up)
  // and emptied the bag. Refresh both right away instead of waiting for the
  // 5-minute background boost poll. Server quote lines are the authority for
  // "this order contains a boost".
  const qc = useQueryClient();
  const confirmedStatus = String(purchaseOrder?.payment_status ?? purchaseOrder?.status ?? "").toLowerCase();
  const confirmedPaid = !!order_id && (confirmedStatus === "paid" || confirmedStatus === "succeeded");
  const isSandboxPayment = orderPaymentMode(purchaseOrder) === "sandbox" && Number(purchaseOrder?.total_cents ?? 0) > 0;
  // Phase E: `commerce_quote.lines[].product_kind` is the INVENTORY projection
  // (`physical | power_up`), so a PDF reads as `power_up` too. Fulfilment truth
  // lives on `delivery_method` — reading the kind here told a customer who
  // bought a download "Activating your XP boost…" (live order 08a3e917).
  const quoteLines = receiptFulfilmentLines(purchaseOrder);
  const orderHasBoost = orderHasBoostLine(quoteLines);
  const orderHasDownload = orderHasDownloadLine(quoteLines);
  /**
   * Review finding MINOR 3: this was `orderHasDownload && !ships`, so an
   * account-unlock-only order still got parcel copy. The question is not "is it
   * a download" but "may this order be described with shipping language at
   * all" — which is also false for a Power-Up.
   */
  const mayShipTalk = mayMentionShipping(quoteLines);
  useEffect(() => {
    if (confirmedPaid) void qc.invalidateQueries({ queryKey: ["cart"] });
  }, [confirmedPaid, order_id, qc]);
  const boostActivation = usePaidOrderBoostSync({
    orderId: order_id, paid: confirmedPaid && !isSandboxPayment, hasBoost: orderHasBoost, signedIn: !isGuestView,
  });

  const ref = order_id ? order_id.slice(0, 8) : null;

  // A sandbox order must say so on the page the customer reads. Not "unknown"
  // — an order with no recorded mode is almost always a real pre-migration one,
  // and stamping UNVERIFIED across a genuine receipt is worse than saying
  // nothing. Only an explicit sandbox order gets the banner.
  const isSandboxOrder = orderPaymentMode(purchaseOrder) === "sandbox";
  const sandboxNotice = isSandboxOrder ? (
    <div className="rounded-xl border border-amber-500/45 bg-amber-500/12 px-4 py-3 text-left">
      <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">Test order</p>
      <p data-testid="sandbox-notice-body" className="mt-1 text-xs leading-relaxed text-foreground">
        {mayShipTalk
          ? "This was placed while the store was in sandbox mode. No real payment was taken and nothing will be shipped."
          : "This was placed while the store was in sandbox mode. No real payment was taken."}
      </p>
    </div>
  ) : null;

  if (isGuestView) {
    return (
      <GuestReceiptView
        orderId={order_id!}
        token={token!}
        guestOrder={guestOrder}
        ref_={ref}
        onStore={() => nav({ to: "/store" })}
        viewerKey={authConfirmed ? user?.id ?? null : null}
        sandboxNotice={sandboxNotice}
      />
    );
  }

  if (needsSignIn) {
    return (
      <ConfirmationShell
        tone="emerald"
        eyebrow={t("rc.yourOrder")}
        title={t("rc.signInToView")}
        subtitle={t("rc.signInToViewSub", { ref: ref ?? "" })}
      >
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5" data-testid="receipt-needs-sign-in">
          <PremiumButton
            variant="gold"
            onClick={() =>
              nav({
                to: "/login",
                search: { redirect: `/checkout/success?order_id=${order_id}` } as never,
              })
            }
            className="w-full"
          >
            {t("rc.signIn")}
          </PremiumButton>
          <PremiumButton variant="ghost" onClick={() => nav({ to: "/store" })} className="w-full">
            {t("rc.continueShopping")}
          </PremiumButton>
        </div>
      </ConfirmationShell>
    );
  }

  const isPaidMember = tier === "pro" || tier === "elite";
  const upsell =
    isResolved && tier && !isPaidMember && purchaseOrder?.total_cents && purchaseOrder.total_cents > 0
      ? computeMembershipUpsell(
          purchaseOrder.total_cents,
          purchaseOrder.currency ?? "MYR",
          tier,
          "pro",
        )
      : null;

  // Signed-in view (existing behaviour).
  // Honest first-sale copy: only a webhook-confirmed paid/succeeded order may
  // claim "Payment confirmed". Pending warns against double payment; failed
  // offers retry + support with the reference. Unknown/loading reads as pending.
  const signedInStatus = String(
    purchaseOrder?.payment_status ?? purchaseOrder?.status ?? "",
  ).toLowerCase();
  const isPaid = signedInStatus === "paid" || signedInStatus === "succeeded";
  const confirmedFreeOrderId = confirmedFreeClaimOrderId(purchaseOrder, order_id);
  const isFreeOrder = isPaid && purchaseOrder?.total_cents === 0;
  const isFailed = signedInStatus === "failed" || signedInStatus === "cancelled";
  // D-117: getOrderReceiptStatus returns the latest payment row's status (null
  // when there is none). "Confirming" is only honest once an attempt exists;
  // an unpaid pending order with no attempt is "Awaiting payment".
  const hasPaymentAttempt = purchaseOrder?.payment_status != null;
  // Until the receipt read has actually returned, payment_status is undefined
  // for every order — including a paid one. Rendering "Awaiting payment …
  // nothing has been charged" in that window tells a customer who just paid
  // that they did not, and invites a second payment. Show a neutral
  // confirming state until data has arrived.
  const receiptPending = !!order_id && signedInReceipt.data === undefined && !signedInReceipt.isError;
  const successSubtitle = !order_id
    ? t("rc.subtitle.orderStarted")
    : receiptPending
      ? t("rc.subtitle.checking")
      : isPaid
      ? // Phase E: a download has nothing "on its way", and neither has a
        // Power-Up. Name the real destination.
        `${isFreeOrder ? t("rc.noPayment") : t("rc.paymentConfirmed")} · ${t("rc.reference", { ref: ref ?? "" })}. ${isSandboxPayment ? t("rc.sandboxDone") : t(paidFulfilmentClauseKey(quoteLines, "library"))}`
      : isFailed
        ? t("rc.subtitle.failed", { ref: ref ?? "" })
        : hasPaymentAttempt
          ? t("rc.subtitle.confirming")
          : t("order.awaitingPayment.body");
  const scene = receiptPending
    ? {
        tone: "emerald" as const,
        eyebrow: "Checking your order",
        title: "Checking your order…",
      }
    : isPaid
    ? {
        tone: "gold" as const,
        eyebrow: isFreeOrder ? "Free access confirmed" : "Order received",
        title: "Bismillah — your order is in.",
      }
    : isFailed
      ? {
          tone: "emerald" as const,
          eyebrow: "Payment not completed",
          title: "Your payment didn't go through.",
        }
      : hasPaymentAttempt
        ? {
            tone: "emerald" as const,
            eyebrow: "Confirming payment",
            title: "We're confirming your payment.",
          }
        : {
            tone: "emerald" as const,
            eyebrow: t("order.awaitingPayment.eyebrow"),
            title: t("order.awaitingPayment.title"),
          };
  return (
    <ConfirmationShell
      tone={scene.tone}
      eyebrow={scene.eyebrow}
      title={scene.title}
      subtitle={successSubtitle}
      aside={
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
          {order_id ? <ReceiptStatusIndicator orderId={order_id} /> : null}
          {upsell && (
            <MembershipUpsellCard upsell={upsell} currency={purchaseOrder?.currency ?? "MYR"} onExplore={() => nav({ to: "/membership" })} />
          )}
          <PremiumButton
            variant={orderHasDownload && isPaid ? "ghost" : "gold"}
            onClick={() => nav({ to: "/orders" })}
            className="w-full"
          >
            {t("rc.viewMyOrders")}
          </PremiumButton>
          <PremiumButton variant="ghost" onClick={() => nav({ to: "/store" })} className="w-full">
            {t("rc.continueShopping")}
          </PremiumButton>
          <button
            type="button"
            onClick={() => nav({ to: "/settings/support/contact" })}
            className="mt-1 text-center text-xs text-muted-foreground underline decoration-muted-foreground/40 underline-offset-4 transition hover:text-foreground"
          >
            {t("rc.needHelp")}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {sandboxNotice}
        {boostActivation.state !== "idle" && (
          <BoostActivationNotice state={boostActivation.state} multiplier={boostActivation.multiplier} />
        )}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <OrderItemsSummary items={purchaseOrder?.order_items} currency={purchaseOrder?.currency ?? "MYR"} />
          {purchaseOrder?.commerce_quote && <CommerceQuoteSummary quote={purchaseOrder.commerce_quote} />}
        </div>
        {!isSandboxPayment && orderHasDownload && isPaid && (
          <DigitalAccessCard
            email={user?.email ?? purchaseOrder?.guest_email ?? null}
            onOpen={() => nav({ to: "/library" })}
          />
        )}
        {isFreeOrder && !isSandboxPayment && <ShareClaimCard productTitle={purchaseOrder?.order_items?.[0]?.product_title} />}
        {isFreeOrder && !isSandboxPayment && authConfirmed && user?.id && order_id && <FreeOrderReviewCard orderId={order_id} />}
        {confirmedFreeOrderId && authConfirmed && user?.id && <FreeRewardReceiptCard key={user.id+":"+confirmedFreeOrderId} claimOrderId={confirmedFreeOrderId} quiet/>}
        {!isSandboxPayment && orderHasDownload && order_id && (
          // License metadata comes from the authorized receipt RPC; order item
          // ids are never treated as entitlement ids.
          <DigitalDeliveryCard
            orderId={order_id}
            isPaid={isPaid}
            isFreeOrder={isFreeOrder}
            showReceiptQr={!isSimpleFreeDownloadReceipt(isFreeOrder, quoteLines)}
            status={signedInStatus}
            isGuest={false}
            viewerKey={authConfirmed ? user?.id ?? null : null}
          />
        )}
        {/*
          Fix round 1 (M8): last in the stack. The rail mounts only after the
          catalogue read returns, so anything below it would jump after first
          paint at 375px — the support link included.
        */}
        <PostPurchaseRail enabled={!isSandboxPayment && orderHasDownload && isPaid} items={purchaseOrder?.order_items} />
      </div>
    </ConfirmationShell>
  );
}

/**
 * Phase C (C4/C5) — a guest's digital files on the signed receipt. Each link
 * goes to the download API route with the guest token (the route's guest
 * branch); no account needed. Renders nothing for physical-only orders.
 */
function GuestDownloads({ orderId, token }: { orderId: string; token: string }) {
  const { t } = useI18n();
  const listFn = useServerFn(listGuestOrderDownloads);
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["guest-downloads", orderId, token],
    queryFn: async () => {
      const result = await listFn({ data: { order_id: orderId, token } });
      if (!result || !["available", "empty", "linked", "expired", "unavailable"].includes(result.status)) throw new Error("guest_downloads_unavailable");
      const items = requireGuestDownloadItems(result);
      if ((result.status === "available") !== (items.length > 0)) throw new Error("guest_downloads_unavailable");
      return { status: result.status, items };
    },
    staleTime: 0,
    retry: false,
  });
  if (isLoading || isFetching) return <p role="status" className="text-xs text-mist">{t("rc.dlChecking")}</p>;
  if (isError || !data || data.status === "unavailable") return (
    <div role="alert" className="rounded-2xl border border-border p-4 text-sm text-pearl">
      <p>{t("rc.dlUnverified")}</p>
      <button type="button" onClick={() => void refetch()} disabled={isFetching} className="mt-2 min-h-11 rounded-xl border border-border px-3">{t("rc.tryAgain")}</button>
    </div>
  );
  if (data.status === "linked") return <p role="status" className="text-sm text-mist">{t("rc.dlLinked")}</p>;
  if (data.status === "expired") return <p role="status" className="text-sm text-mist">{t("rc.dlExpired")}</p>;
  if (data.status === "empty") return <p role="status" className="text-sm text-mist">{t("rc.dlEmpty")}</p>;
  const items = data.items;
  return (
    <div
      data-testid="guest-downloads"
      className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4"
    >
      <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-emerald-300">
        {t("rc.yourDownloads")}
      </p>
      <ul className="space-y-2">
        {items.map((it) => (
          <li key={it.entitlementId} className="flex items-center gap-3">
            <span className="min-w-0 flex-1 truncate text-sm text-pearl">
              {it.title ?? "Digital product"}
              <span className="ml-1 text-[11px] text-mist">· {it.downloadsLeft} left</span>
            </span>
            {it.downloadsLeft > 0 ? (
              <a
                href={`/api/store/download/${it.entitlementId}?token=${encodeURIComponent(token)}`}
                className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl bg-emerald-500/90 px-4 text-sm font-medium text-black"
              >
                Download
              </a>
            ) : (
              <span className="text-[11px] uppercase tracking-widest text-mist">Limit reached</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Spec 017 D-05: receipt-token errors that a retry can never fix. */
export function isTerminalReceiptError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /order not found|has expired|invalid token/i.test(msg);
}

function GuestReceiptView({
  orderId,
  token,
  guestOrder,
  ref_,
  onStore,
  viewerKey,
  sandboxNotice,
}: {
  orderId: string;
  token: string;
  guestOrder: ReturnType<typeof useQuery<any>>;
  ref_: string | null;
  onStore: () => void;
  viewerKey: string | null;
  sandboxNotice: ReactNode;
}) {
  const o: any = guestOrder.data;
  const { t } = useI18n();
  const nav = useNavigate();
  // Spec 017 D-05: the token read finished and found nothing → the link is
  // wrong or expired. Say so instead of "Loading your receipt…" forever.
  const receiptNotFound = guestOrder.isError && isTerminalReceiptError(guestOrder.error);
  // Keep the persisted order state primary, but recognize its settled
  // fulfillment states so packed/shipped/delivered guests retain digital
  // access. A refund/cancellation signal from either source always wins.
  const guestOrderStatus = String(o?.status ?? "").toLowerCase();
  const guestPaymentStatus = String(o?.payment_status ?? "").toLowerCase();
  const guestStatus = guestOrderStatus || guestPaymentStatus;
  const guestHasRefundOrCancellation = [guestOrderStatus, guestPaymentStatus]
    .some((status) => ["cancelled", "canceled", "refunded"].includes(status));
  const isGuestPaid = !guestHasRefundOrCancellation && (
    isPaidFulfillmentStatus(guestOrderStatus) ||
    (!guestOrderStatus && guestPaymentStatus === "succeeded")
  );
  const isGuestFailed = guestHasRefundOrCancellation || [guestOrderStatus, guestPaymentStatus]
    .some((status) => status === "failed");
  const guestHasAttempt = o?.has_payment_attempt === true;
  const isGuestFreeOrder = isGuestPaid && o?.total_cents === 0;
  const isSandboxPayment = orderPaymentMode(o) === "sandbox" && Number(o?.total_cents ?? 0) > 0;
  /**
   * Review finding IMPORTANT 1 — this view promised a parcel for every paid
   * order: "shipping to <city>. Your order is on its way.", so the guest who
   * bought the live PDF read exactly the sentence the signed-in view had
   * already been fixed to stop saying. `getOrderByToken` already selects
   * `commerce_quote`, so the same lines are right here.
   */
  const guestQuoteLines = receiptFulfilmentLines(o);
  const guestMayShipTalk = mayMentionShipping(guestQuoteLines);
  const guestHasDownload = orderHasDownloadLine(guestQuoteLines);
  const linkedDownload = o?.accountLinked === true && guestHasDownload;
  const guestPaidClause = isSandboxPayment ? t("rc.sandboxDoneGuest") : linkedDownload
    ? `${guestMayShipTalk ? t("rc.fulfil.parcel") + " " : ""}${t("rc.linkedDownloads")}`
    : t(paidFulfilmentClauseKey(guestQuoteLines, "receipt"));
  const guestStatusLine = !o
    ? null
    : isGuestPaid
      ? `${isGuestFreeOrder ? t("rc.noPayment") : t("rc.paymentConfirmed")} · ${t("rc.reference", { ref: ref_ ?? "" })}. ${guestPaidClause}`
      : isGuestFailed
        ? t("rc.subtitle.failed", { ref: ref_ ?? "" })
        : guestHasAttempt
          ? t("rc.subtitle.confirmingGuest")
          : t("order.awaitingPayment.body");
  const resend = useServerFn(resendGuestSignInLink);
  const [cooldown, setCooldown] = useState(0);
  const qc = useQueryClient();
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  const m = useMutation({
    mutationFn: () => resend({ data: { order_id: orderId, token } }),
    onSuccess: () => {
      toast.success("Sign-in link resent — check your inbox.");
      setCooldown(60);
    },
    onError: (e: any) => {
      const msg = e?.message ?? "Could not resend link";
      toast.error(msg);
      if (/minute|wait|throttl/i.test(msg)) setCooldown(60);
    },
  });
  return (
    <ConfirmationShell
      tone="gold"
      eyebrow={receiptNotFound ? "Receipt not found" : isGuestFreeOrder ? "Free access confirmed" : "Order received"}
      title={o ? `Bismillah — order #${ref_} is in.` : receiptNotFound ? "We couldn't find this receipt" : "Order received"}
      subtitle={
        o
          ? `${formatPriceCents(o.total_cents ?? 0, o.currency ?? "MYR")}${guestMayShipTalk ? ` · shipping to ${o.shipping_city ?? "you"}` : ""}. ${guestStatusLine} Your secure receipt is below. Use the button below to request a separate sign-in link if you need one.`
          : receiptNotFound
            ? t("rc.guestInvalid")
            : guestOrder.isError
              ? t("rc.guestLoadFail")
              : t("rc.guestLoading")
      }
      aside={
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
          {(() => {
            const guestUpsell =
              o?.total_cents && o.total_cents > 0
                ? computeMembershipUpsell(o.total_cents, o.currency ?? "MYR", "free", "pro")
                : null;
            return guestUpsell ? (
              <MembershipUpsellCard upsell={guestUpsell} currency={o?.currency ?? "MYR"} onExplore={onStore} />
            ) : null;
          })()}
          {guestOrder.isError && !receiptNotFound && (
            <PremiumButton
              variant="ghost"
              onClick={() =>
                qc.invalidateQueries({
                  queryKey: ["guest-order", orderId, token],
                })
              }
              className="w-full"
            >
              {t("rc.retryReceipt")}
            </PremiumButton>
          )}
          {!isSandboxPayment && <PremiumButton
            variant="gold"
            onClick={() => m.mutate()}
            disabled={m.isPending || cooldown > 0 || !o}
            className="w-full"
          >
            <Mail className="mr-2 inline h-4 w-4" />
            {cooldown > 0
              ? t("rc.resendIn", { n: cooldown })
              : m.isPending
                ? t("rc.sending")
                : t("rc.resendMagicLink")}
          </PremiumButton>}
          <PremiumButton variant="ghost" onClick={onStore} className="w-full">
            {t("rc.continueShopping")}
          </PremiumButton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {sandboxNotice}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <OrderItemsSummary items={o?.order_items} currency={o?.currency ?? "MYR"} />
          {o?.commerce_quote && <CommerceQuoteSummary quote={o.commerce_quote} />}
        </div>
        {!isSandboxPayment && guestHasDownload && (
          <DigitalDeliveryCard
            orderId={orderId}
            guestToken={token}
            isPaid={isGuestPaid}
            isFreeOrder={isGuestFreeOrder}
            showReceiptQr={!isSimpleFreeDownloadReceipt(isGuestFreeOrder, guestQuoteLines)}
            status={guestStatus}
            isGuest={!o?.accountLinked}
            viewerKey={viewerKey}
            whatsappNumber={o?.whatsapp_number ?? null}
          />
        )}
        {isGuestFreeOrder && !isSandboxPayment && <ShareClaimCard productTitle={o?.order_items?.[0]?.product_title} />}
        {!isSandboxPayment && isGuestPaid && guestHasDownload && !o?.accountLinked && (
          <GuestDownloads orderId={orderId} token={token} />
        )}
        {!isSandboxPayment && isGuestPaid && linkedDownload && (
          <PremiumButton
            variant="gold"
            onClick={() => nav({ to: "/login", search: { redirect: "/library" } })}
            className="w-full"
          >
            {t("rc.librarySignIn")}
          </PremiumButton>
        )}
        {/* R166: Guest receipt return / refund appeal & support card */}
        {isGuestPaid && (
          <GuestReceiptHelpCard
            orderId={orderId}
            guestToken={token}
            status={guestStatus}
            isFree={isGuestFreeOrder}
          />
        )}
        {/* Fix round 1 (M8): last, for the same no-layout-shift reason as the member view. */}
        <PostPurchaseRail
          enabled={!isSandboxPayment && isGuestPaid && orderHasDownloadLine(guestQuoteLines)}
          items={o?.order_items}
        />
      </div>
    </ConfirmationShell>
  );
}

/**
 * Review ask on a free-order receipt. Reuses the existing verified-buyer review
 * flow on /orders (settled free claims are allowed to review), so no new backend.
 */
function FreeOrderReviewCard({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  return (
    <section
      data-testid="free-order-review-card"
      className="rounded-2xl border border-border bg-card p-4 text-left"
    >
      <h2 className="text-base font-bold text-pearl">{t("rc.reviewAsk.title")}</h2>
      <p className="mt-0.5 text-xs text-mist">{t("rc.reviewAsk.body")}</p>
      <a
        href={`/orders?order=${encodeURIComponent(orderId)}`}
        className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-400/15 px-4 py-3 text-sm font-bold text-amber-200 transition hover:bg-amber-400/25"
      >
        <Star className="size-4" aria-hidden />
        {t("rc.reviewAsk.cta")}
      </a>
    </section>
  );
}

function GuestReceiptHelpCard({
  orderId,
  guestToken,
  status,
  isFree = false,
}: {
  orderId: string;
  guestToken: string;
  status: string;
  isFree?: boolean;
}) {
  const { t } = useI18n();
  const [appealOpen, setAppealOpen] = useState(false);
  const orderRef = orderId.slice(0, 8).toUpperCase();
  // A free order has nothing to refund, so the return / refund appeal is never offered.
  const canAppeal = !isFree && ["paid", "packed", "shipped", "delivered"].includes(status);
  return (
    <div className="rounded-2xl border border-border bg-card p-4 text-left" data-testid="guest-receipt-help-card">
      <p className="text-xs font-semibold text-foreground">{t("rc.helpTitle", { ref: orderRef })}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {isFree
          ? t("rc.helpFreeBody")
          : status === "refund_requested"
            ? "Your refund appeal is under review by our store team."
            : "Submit a return or refund appeal directly from this receipt, or contact support."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canAppeal && (
          <button
            type="button"
            onClick={() => setAppealOpen(true)}
            className="inline-flex h-9 items-center rounded-full border border-border bg-background px-3 text-xs font-semibold text-foreground hover:border-emerald-400/50"
          >
            {t("rc.requestReturn")}
          </button>
        )}
        <a
          href={`/settings/support/contact?order=${encodeURIComponent(orderId)}`}
          className="inline-flex h-9 items-center rounded-full border border-border bg-background px-3 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          {t("rc.contactSupport")}
        </a>
      </div>
      <OrderRefundAppealModal
        open={appealOpen}
        onClose={() => setAppealOpen(false)}
        orderId={orderId}
        orderRef={orderRef}
        guestToken={guestToken}
      />
    </div>
  );
}

function BoostActivationNotice({ state, multiplier }: {
  state: "activating" | "active" | "delayed" | "error";
  multiplier: number | null;
}) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="boost-activation"
      data-state={state}
      className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-left text-xs text-amber-100"
    >
      <Zap className={`h-4 w-4 shrink-0 text-amber-300 ${state === "activating" ? "animate-pulse motion-reduce:animate-none" : ""}`} aria-hidden="true" />
      <span>
        {state === "active"
          ? `Your ${multiplier}× XP boost is active.`
          : state === "error"
            ? t("store.boost.unavailable")
            : state === "delayed"
            ? "Your XP boost is still activating. It will appear on your profile shortly."
            : "Activating your XP boost…"}
      </span>
    </div>
  );
}

function MembershipUpsellCard({
  upsell,
  currency,
  onExplore,
}: {
  upsell: NonNullable<ReturnType<typeof computeMembershipUpsell>>;
  currency: string;
  onExplore: () => void;
}) {
  const { t } = useI18n();
  const upsellPrice = formatPriceCents(upsell.memberPriceCents, currency);
  const upsellHeadline = t("rc.upsell.headline", { price: upsellPrice });
  const upsellSubline = upsell.ordersToRepay > 0
    ? t(upsell.ordersToRepay === 1 ? "rc.upsell.repayOne" : "rc.upsell.repayMany", { count: upsell.ordersToRepay })
    : t("rc.upsell.unlock", { pct: memberDiscountPct(upsell.tier), tier: TIER_LABEL[upsell.tier] });
  return (
    <div
      data-testid="membership-upsell"
      className="rounded-2xl border border-amber-400/30 bg-gradient-to-b from-amber-400/10 to-amber-400/5 p-4 text-left"
    >
      <div className="flex items-center gap-2">
        <Crown className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
          {t("rc.proMembership")}
        </p>
      </div>
      <p className="mt-2 text-sm font-semibold text-pearl">{upsellHeadline}</p>
      <p className="mt-1 text-xs text-mist">{upsellSubline}</p>
      <button
        type="button"
        onClick={onExplore}
        className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-full border border-gold/40 bg-gold/15 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-gold transition hover:bg-gold/25"
      >
        {t("rc.unlockPro")}
      </button>
    </div>
  );
}
