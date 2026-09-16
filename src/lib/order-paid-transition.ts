/**
 * Compare-and-set for marking a Store order paid.
 *
 * HitPay can deliver both `completed` and `succeeded` for the same payment
 * request. Those are different event_type values, so the webhook dedupe key
 * (payment_request_id + event_type) does not collapse them. Without a status
 * predicate on the order UPDATE, two concurrent success topics can both pass
 * the snapshot "not yet fulfilled" check and both run guest-account, receipt,
 * notify, and flex/entry side effects.
 *
 * The money authority is the row transition itself: only `pending` may become
 * `paid`. Any other current status is classified, never overwritten.
 */

export const PAID_ELIGIBLE_ORDER_STATUS = "pending";

export const FULFILLED_ORDER_STATUSES = [
  "paid",
  "packed",
  "shipped",
  "delivered",
] as const;

export const CLOSED_ORDER_STATUSES = [
  "cancelled",
  "abandoned",
  "failed",
  "refunded",
] as const;

export type PaidTransitionOutcome =
  | "applied"
  | "already_fulfilled"
  | "closed"
  | "missing"
  | "conflict";

export type PaidCasMissResolution = {
  outcome: PaidTransitionOutcome;
  /** CAS miss never owns fulfilment. Winner is the UPDATE that returned the row. */
  rerunSideEffects: false;
  /** already_fulfilled / closed acknowledge 200. missing / conflict / still-pending fail closed. */
  acknowledge: boolean;
};

export function classifyOrderStatusForPaidTransition(
  status: string | null | undefined,
): PaidTransitionOutcome {
  const current = String(status ?? "").trim().toLowerCase();
  if (!current) return "missing";
  if (current === PAID_ELIGIBLE_ORDER_STATUS) return "applied";
  if ((FULFILLED_ORDER_STATUSES as readonly string[]).includes(current)) {
    return "already_fulfilled";
  }
  if ((CLOSED_ORDER_STATUSES as readonly string[]).includes(current)) {
    return "closed";
  }
  return "conflict";
}

/**
 * Filter values for the paid UPDATE. Callers MUST include
 * `.eq("status", paidTransitionStatusPredicate())` so a concurrent
 * success topic cannot overwrite packed/shipped/paid.
 */
export function paidTransitionStatusPredicate(): string {
  return PAID_ELIGIBLE_ORDER_STATUS;
}

/**
 * After a paid UPDATE matches zero rows, re-read status and decide.
 * Never rerun receipt / account / notify / flex / entry / XP.
 */
export function resolvePaidOrderCasMiss(
  status: string | null | undefined,
): PaidCasMissResolution {
  const outcome = classifyOrderStatusForPaidTransition(status);
  if (outcome === "already_fulfilled" || outcome === "closed") {
    return { outcome, rerunSideEffects: false, acknowledge: true };
  }
  return { outcome, rerunSideEffects: false, acknowledge: false };
}
