/**
 * Refund lifecycle state machine (FR-003-022, AC-003-006).
 *
 * Distinct states:
 * - requested: local refund intent registered by customer or staff
 * - provider_sent: payload dispatched to payment gateway
 * - confirmed: provider returned settlement confirmation
 * - failed: provider permanently rejected the refund
 * - retryable: transient gateway error; may retry
 * - provider_unavailable: automated worker not present in environment; requires manual/retryable action
 *
 * Strict invariant: a local status flip (pending_refund, refund_requested, or
 * even `refunded`) MUST NOT be presented as confirmed. Confirmation requires
 * provider_refund_status of confirmed/settled. A local `refunded` row with no
 * provider evidence is UNVERIFIED (S-R12) and stays unconfirmed.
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
  provider_refund_status?: string | null;
}): RefundLifecycleResult {
  const providerStatus = order.provider_refund_status?.toLowerCase() || null;
  const localStatus = order.status?.toLowerCase() ?? "";

  // Provider evidence is the only confirmation authority. Local `refunded`
  // used to short-circuit this and present a local flip as settled.
  if (providerStatus === "confirmed" || providerStatus === "settled") {
    return {
      state: "confirmed",
      isConfirmed: true,
      canRetry: false,
      message: "Refund confirmed and settled with payment provider.",
    };
  }

  if (providerStatus === "sent" || providerStatus === "processing") {
    return {
      state: "provider_sent",
      isConfirmed: false,
      canRetry: false,
      message: "Refund dispatched to payment gateway; awaiting confirmation.",
    };
  }

  if (providerStatus === "failed") {
    return {
      state: "failed",
      isConfirmed: false,
      canRetry: false,
      message: "Refund rejected by payment provider.",
    };
  }

  if (providerStatus === "retryable" || providerStatus === "timeout") {
    return {
      state: "retryable",
      isConfirmed: false,
      canRetry: true,
      message: "Transient error communicating with payment provider; retryable.",
    };
  }

  if (providerStatus === "unavailable") {
    return {
      state: "provider_unavailable",
      isConfirmed: false,
      canRetry: true,
      message: "Automated refund worker unavailable in this environment; manual settlement or retry required.",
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
    message: "No active refund operation.",
  };
}
