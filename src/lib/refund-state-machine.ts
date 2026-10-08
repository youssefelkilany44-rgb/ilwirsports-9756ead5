/**
 * Refund lifecycle state machine (FR-003-022, AC-003-006).
 *
 * Canonical refund truth is the `refund_requests` ledger, whose status
 * vocabulary is exactly what the refund executor writes: `processing`
 * (claim submitted to the provider rail), `failed`, `UNVERIFIED` (provider
 * outcome unknown; amount stays reserved), and `refunded` (provider
 * confirmed with reference + exact amount). There is intentionally no
 * `orders.provider_refund_status` column — callers MUST pass the latest
 * `refund_requests.status` for the order as `refundRequestStatus`.
 *
 * Distinct states:
 * - requested: local refund intent registered by customer or staff, or no
 *   refund activity at all (distinguished by message / canRetry)
 * - provider_sent: ledger shows the payload was submitted to the gateway
 * - confirmed: ledger shows provider settlement confirmation
 * - failed: ledger shows the refund failed
 * - retryable: transient gateway error, or an UNVERIFIED outcome that needs
 *   reconciliation before any retry (canRetry stays false there)
 * - provider_unavailable: automated worker not present in environment; requires manual/retryable action
 *
 * Strict invariant: a local status flip (pending_refund, refund_requested, or
 * even `refunded`) MUST NOT be presented as confirmed. Confirmation requires
 * a ledger `refunded` row. A local `refunded` row with no ledger evidence is
 * UNVERIFIED (S-R12) and stays unconfirmed.
 */

export type RefundLifecycleState =
  | "requested"
  | "provider_sent"
  | "confirmed"
  | "failed"
  | "retryable"
  | "provider_unavailable";

export type RefundLifecycleResult = {
  state: RefundLifecycleState;
  isConfirmed: boolean;
  canRetry: boolean;
  message: string;
};

export function getRefundLifecycleState(order: {
  status: string;
  /**
   * Latest `refund_requests.status` for this order, or null when the ledger
   * holds no row. The ONLY confirmation authority is the value `refunded`.
   */
  refundRequestStatus?: string | null;
}): RefundLifecycleResult {
  const ledgerStatus = (order.refundRequestStatus ?? "").trim().toLowerCase() || null;
  const localStatus = order.status?.toLowerCase() ?? "";

  // Ledger evidence is the only confirmation authority. Only `refunded`
  // (written after the provider returned a reference and the exact amount
  // verified) may be presented as actually refunded.
  if (ledgerStatus === "refunded") {
    return {
      state: "confirmed",
      isConfirmed: true,
      canRetry: false,
      message: "Refund confirmed and settled with payment provider.",
    };
  }

  if (ledgerStatus === "processing") {
    return {
      state: "provider_sent",
      isConfirmed: false,
      canRetry: false,
      message: "Refund submitted to payment provider; awaiting confirmation.",
    };
  }

  if (ledgerStatus === "failed") {
    return {
      state: "failed",
      isConfirmed: false,
      // A failed ledger row never reached the provider (provider exceptions
      // are recorded as UNVERIFIED), so the same refund may be retried.
      canRetry: true,
      message: "Refund was not sent to the payment provider. Fix the reason shown, then retry.",
    };
  }

  // UNVERIFIED means the provider may already have moved the money. It must
  // never read as confirmed and must never invite a blind retry: reconcile
  // first, while the amount stays reserved.
  if (ledgerStatus === "unverified") {
    return {
      state: "retryable",
      isConfirmed: false,
      canRetry: false,
      message:
        "Refund outcome unverified; reconcile with the provider before any retry.",
    };
  }

  // A ledger value this machine does not recognise fails closed: never
  // confirmed, never retryable, parked for a human. (Values such as
  // `retryable`, `timeout` or `unavailable` are not part of the ledger
  // vocabulary and are deliberately NOT mapped to actionable states.)
  if (ledgerStatus !== null) {
    return {
      state: "requested",
      isConfirmed: false,
      canRetry: false,
      message: `Unrecognized refund ledger status '${order.refundRequestStatus}'; reconciliation required.`,
    };
  }

  // Local refunded / pending without provider execution is not confirmation.
  if (
    localStatus === "pending_refund" ||
    localStatus === "refund_requested" ||
    localStatus === "refunded"
  ) {
    return {
      state: "requested",
      isConfirmed: false,
      canRetry: true,
      message:
        localStatus === "refunded"
          ? "Order marked refunded locally; provider settlement is not confirmed."
          : "Refund requested locally; awaiting provider dispatch.",
    };
  }

  return {
    state: "requested",
    isConfirmed: false,
    canRetry: false,
    message: "No refund requested.",
  };
}
