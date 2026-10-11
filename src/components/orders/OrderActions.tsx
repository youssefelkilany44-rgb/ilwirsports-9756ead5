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
 */
import { Link } from "@tanstack/react-router";
import { Download, LifeBuoy, MessageCircle, Receipt } from "lucide-react";
import { supportHrefForOrder, whatsappOrderInquiryUrl } from "@/lib/store/order-contact";

/** Money has cleared: the states in which a download exists and a refund is a real request. */
const SETTLED_STATUSES = new Set(["paid", "packed", "shipped", "delivered"]);

const CONTROL_CLASS =
  "inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold";

export interface OrderActionsProps {
  orderId: string;
  /** `#A099BD6D`, for accessible names and the WhatsApp prefill. */
  orderRef: string;
  status: string;
  /** From `orderHasDownloadLine(order.commerce_quote?.lines)`. */
  hasDownload: boolean;
  /** `store_deployment.whatsapp_order_number`, or null when unset. */
  whatsappNumber: string | null;
}

export function OrderActions({
  orderId,
  orderRef,
  status,
  hasDownload,
  whatsappNumber,
}: OrderActionsProps) {
  const settled = SETTLED_STATUSES.has(status);
  const waHref = whatsappOrderInquiryUrl(whatsappNumber, orderId);
  const showDownload = hasDownload && settled;
  const showRefund = settled;

  return (
    // No `border-t` on the row: the card's Total line above already draws one
    // and OrderTimeline below draws its own, so a third stacks two hairlines
    // 8px apart.
    <div data-testid="order-actions" className="mt-3 flex flex-wrap items-center gap-2">
      {showDownload ? (
        <Link
          to="/library"
          aria-label={`Download now — order ${orderRef}`}
          className={`${CONTROL_CLASS} border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow hover:bg-emerald-glow/20`}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download now
        </Link>
      ) : null}

      {waHref ? (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Inquire on WhatsApp — order ${orderRef}`}
          className={`${CONTROL_CLASS} border-border bg-card/60 text-mist hover:text-gold`}
        >
          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Inquire on WhatsApp
        </a>
      ) : null}

      <a
        href={supportHrefForOrder(orderId)}
        aria-label={`Ask about this order — ${orderRef}`}
        className={`${CONTROL_CLASS} border-border bg-card/60 text-mist hover:text-gold`}
      >
        <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
        Ask about this order
      </a>

      {showRefund ? (
        <a
          href={supportHrefForOrder(orderId, "refund")}
          aria-label={`Request a refund — order ${orderRef}`}
          className={`${CONTROL_CLASS} border-border bg-card/60 text-mist hover:text-gold`}
        >
          <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
          Request a refund
        </a>
      ) : null}
    </div>
  );
}
