/**
 * Phase E Task 2 — the things a customer can actually DO with an order.
 *
 * Before this, the card offered nothing. A buyer who had paid for a PDF could
 * not reach the file; a buyer with a question had no route from the order to a
 * human; the word "refund" appeared nowhere a customer could see.
 *
 * Rules this component holds to:
 *   - Only actions that apply are rendered. No greyed-out promises, no control
 *     that opens something empty.
 *   - "Request a refund" opens SUPPORT with the order attached. There is no
 *     customer-facing refund server fn in this codebase and inventing one
 *     touches money, so the button says exactly what it does.
 *   - The WhatsApp control disappears when no store number is configured,
 *     rather than rendering a link with no recipient.
 *   - Every control has an accessible name that names the order, so a screen
 *     reader moving through a list of orders can tell them apart.
 *
 * Review round 1 fixed two ways these controls were only HALF live:
 *
 *   IMPORTANT A — the WhatsApp control was a raw `<a target="_blank">` on a
 *   custom scheme, which bypassed `openExternal`. Off-app that is a dead
 *   control: tapped inside the Lovable preview iframe, or in any desktop
 *   browser with no WhatsApp installed, the browser opened a blank tab and the
 *   customer got no scheme-denial toast and no copy-and-paste fallback.
 *   `external-open.ts` owns the strategy ladder (window_open -> anchor ->
 *   window_top), the visibility watchdog and the telemetry; the WhatsApp
 *   control here goes through `openWhatsAppChat` (phone-aware, same watchdog
 *   + inquiry fallback as the share flow) — NOT `openExternal`, which ladders
 *   and tracks but has NO watchdog and NO fallback.
 *   Every WhatsApp entry point in this app goes through `external-open.ts`, and this file is now listed in
 *   `src/test/whatsapp-share-uses-external-open.test.ts` so the next person
 *   cannot quietly regress it.
 *
 *   IMPORTANT B — the three support controls were plain `<a href>`, copied
 *   from the `ReceiptStatusIndicator` precedent. Inside the Capacitor webview
 *   that cold-boots the whole SPA instead of routing. `/settings/support/
 *   contact` now declares `validateSearch`, so a typed `<Link search={…}>` is
 *   available and is used.
 */
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen, Download, LifeBuoy, MessageCircle, Receipt, Star } from "lucide-react";
import { openWhatsAppChat } from "@/lib/external-open";
import { whatsappOrderInquiry } from "@/lib/store/order-contact";
import { track } from "@/lib/analytics";
import { useI18n } from "@/lib/i18n";
import { OrderRefundAppealModal } from "@/components/orders/OrderRefundAppealModal";
import { isOrderReviewable } from "@/lib/store/order-review-gate";
import {
  OrderReviewModal,
  type ReviewableOrderProduct,
} from "@/components/orders/OrderReviewModal";

/** Money has cleared: the states in which a download exists and a refund is a real request. */
const SETTLED_STATUSES = new Set(["paid", "packed", "shipped", "delivered"]);

const CONTROL_CLASS =
  "inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-2 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold";

const QUIET_CONTROL = `${CONTROL_CLASS} border-border bg-card/60 text-mist hover:text-gold`;

/**
 * The reserved height of the row, so the card measures the same before and
 * after the store contact number resolves (review finding MINOR C).
 */
export const ORDER_ACTIONS_GRID_CLASS = "mt-3 grid grid-cols-2 auto-rows-[44px] items-center gap-2";

export const ORDER_ACTIONS_RESERVED_CLASS = ORDER_ACTIONS_GRID_CLASS;

export interface OrderActionsProps {
  orderId: string;
  /** `#A099BD6D`, for accessible names and the WhatsApp prefill. */
  orderRef: string;
  status: string;
  /** From `orderHasDownloadLine(order quote lines)`. */
  hasDownload: boolean;
  /** `store_deployment.whatsapp_order_number`, or null when unset. */
  whatsappNumber: string | null;
  /** True for `payment_mode === "free"` claims — hides refund button and uses Library CTA. */
  isFree?: boolean;
  /** Integer minor-unit total; refund button is never shown when <= 0. */
  totalCents?: number;
  /** True when an unpaid pending order still has an active reservation and can resume checkout. */
  canContinueCheckout?: boolean;
  /** Reviewable products resolved for this order (paid or free claim). */
  reviewableProducts?: ReviewableOrderProduct[];
  /** Optional product id from `?review=<productId>` deep link to auto-open the modal. */
  autoOpenReviewProductId?: string | null;
  /** Optional `?rating=1..5` deep-link value preselected in the review modal. */
  autoOpenReviewRating?: number | null;
  /** True when some line physically ships (digital-only paid orders may review without a courier step). */
  needsShipping?: boolean;
}

export function OrderActions({
  orderId,
  orderRef,
  status,
  hasDownload,
  whatsappNumber,
  isFree = false,
  totalCents,
  canContinueCheckout = false,
  reviewableProducts = [],
  autoOpenReviewProductId = null,
  autoOpenReviewRating = null,
  needsShipping = false,
}: OrderActionsProps) {
  const { t } = useI18n();
  const settled = SETTLED_STATUSES.has(status);
  const inquiry = isFree ? null : whatsappOrderInquiry(whatsappNumber, orderId);
  const showDownload = hasDownload && settled;
  const showRefund = settled && !isFree && (totalCents === undefined || totalCents > 0);
  const showContinue = canContinueCheckout && status === "pending" && !isFree;
  const showReview = isOrderReviewable({ status, isFree, hasDownload, needsShipping }) && reviewableProducts.length > 0;

  return (
    // No `border-t` on the row: the card's Total line above already draws one
    // and OrderTimeline below draws its own, so a third stacks two hairlines
    // 8px apart.
    // 2-column grid with fixed 36px rows (fix round 2): at 375px four pills
    // wrap to ~2 lines under flex-wrap, so a one-line reservation could never
    // match. Grid + identical reservation class = no re-measure. Pixel result
    // UNVERIFIED until a real browser at 375px.
    <div data-testid="order-actions" className={ORDER_ACTIONS_GRID_CLASS}>
      {showContinue ? (
        <Link
          to="/checkout"
          search={{ order_id: orderId } as any}
          data-testid="order-continue-checkout"
          aria-label={`Continue checkout — order ${orderRef}`}
          className={`${CONTROL_CLASS} col-span-2 justify-center border-emerald-glow/50 bg-emerald-glow/15 text-emerald-glow hover:bg-emerald-glow/25`}
        >
          {t("hk.ordContinue")}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ) : null}

      {showDownload ? (
        <Link
          to="/library"
          search={isFree ? ({ order: orderId } as any) : undefined}
          aria-label={t("ord.actions.aria", { action: isFree ? t("ord.actions.openLibrary") : t("ord.actions.downloadNow"), ref: orderRef })}
          className={`${CONTROL_CLASS} border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow hover:bg-emerald-glow/20`}
        >
          {isFree ? (
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {isFree ? t("hk.ordOpenLibrary") : t("hk.ordDownload")}
        </Link>
      ) : null}

      {inquiry ? (
        // Deliberately an anchor, not a Link: this leaves the app. The `href`
        // stays real so long-press / "open in new tab" / copy-link still work,
        // and the click is intercepted so the handoff goes through the
        // phone-aware launcher (watchdog + inquiry fallback), never raw.
        <a
          href={inquiry.url}
          onClick={(e) => {
            e.preventDefault();
            openWhatsAppChat(inquiry, {
              context: "order_inquiry",
              fallbackHint: t("ord.actions.supportHint"),
            });
          }}
          aria-label={`Inquire on WhatsApp — order ${orderRef}`}
          className={QUIET_CONTROL}
        >
          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
          {t("hk.ordWhatsapp")}
        </a>
      ) : null}

      <Link
        to="/settings/support/contact"
        search={{ order: orderId }}
        aria-label={`Ask support about order ${orderRef}`}
        className={QUIET_CONTROL}
      >
        <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
        {t("hk.ordSupport")}
      </Link>

      {showReview ? (
        <OrderReviewTrigger
          orderId={orderId}
          orderRef={orderRef}
          isFree={isFree}
          products={reviewableProducts}
          autoOpenProductId={autoOpenReviewProductId}
          autoOpenRating={autoOpenReviewRating}
        />
      ) : null}

      {showRefund ? (
        <RefundAppealTrigger orderId={orderId} orderRef={orderRef} className={QUIET_CONTROL} />
      ) : null}
    </div>
  );
}

function OrderReviewTrigger({
  orderId,
  orderRef,
  isFree,
  products,
  autoOpenProductId,
  autoOpenRating = null,
}: {
  orderId: string;
  orderRef: string;
  isFree: boolean;
  products: ReviewableOrderProduct[];
  autoOpenProductId?: string | null;
  autoOpenRating?: number | null;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (autoOpenProductId && products.some((p) => p.productId === autoOpenProductId)) {
      setOpen(true);
    }
  }, [autoOpenProductId, products]);

  const reviewedCount = products.filter((p) => Boolean(p.existingReview)).length;
  const allReviewed = reviewedCount === products.length && products.length > 0;
  const firstRating = products[0]?.existingReview?.rating;
  const label = allReviewed
    ? products.length === 1 && firstRating
      ? t("hk.ordReviewedOne", { r: firstRating })
      : t("hk.ordReviewedMany", { n: reviewedCount, m: products.length })
    : t("hk.ordReview");

  return (
    <>
      <button
        type="button"
        data-testid="order-review-trigger"
        onClick={() => setOpen(true)}
        aria-label={t("ord.actions.aria", { action: allReviewed ? t("ord.actions.editReview") : t("ord.actions.leaveReview"), ref: orderRef })}
        className={`${CONTROL_CLASS} ${
          allReviewed
            ? "border-gold/30 bg-gold/10 text-gold hover:bg-gold/20"
            : "border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25"
        }`}
      >
        <Star
          className={`h-3.5 w-3.5 ${allReviewed ? "fill-amber-400 text-amber-400" : ""}`}
          aria-hidden="true"
        />
        {label}
      </button>
      <OrderReviewModal
        open={open}
        onClose={() => setOpen(false)}
        orderId={orderId}
        orderRef={orderRef}
        isFree={isFree}
        products={products}
        initialProductId={autoOpenProductId}
        initialRating={autoOpenRating}
      />
    </>
  );
}

function RefundAppealTrigger({
  orderId,
  orderRef,
  className,
}: {
  orderId: string;
  orderRef: string;
  className: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Request a refund — order ${orderRef}`}
        className={className}
      >
        <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
        {t("hk.ordRefund")}
      </button>
      <OrderRefundAppealModal
        open={open}
        onClose={() => setOpen(false)}
        orderId={orderId}
        orderRef={orderRef}
      />
    </>
  );
}
