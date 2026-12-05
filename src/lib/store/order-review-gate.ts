/**
 * When may a customer review an order?
 *
 * Owner rule (6 Dec): the review button appears only once the order is
 * DELIVERED. Paid / packed / shipped never show it. Orders that never go
 * through the courier (fully digital downloads and free claims) have no
 * "delivered" step, so a PAID digital or free order counts as delivered the
 * moment it is fulfilled. Server-side submitProductReview keeps its own
 * verified-buyer gate; this decides only whether the UI offers the control.
 */
export interface ReviewGateInput {
  status: string | null | undefined;
  isFree?: boolean;
  /** True when some line is a private download. */
  hasDownload?: boolean;
  /** True when some line physically ships. */
  needsShipping?: boolean;
}

export function isOrderReviewable({ status, isFree = false, hasDownload = false, needsShipping = false }: ReviewGateInput): boolean {
  if (status === "delivered") return true;
  const noCourier = isFree ? !needsShipping : hasDownload && !needsShipping;
  return noCourier && (status === "paid");
}

/** Parse a `?rating=` deep-link value to an integer star 1..5, else null. */
export function parseReviewRating(raw: string | null | undefined): number | null {
  if (!raw || !/^[1-5]$/.test(raw)) return null;
  return Number(raw);
}
