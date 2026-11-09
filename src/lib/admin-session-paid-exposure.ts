/**
 * Conservative money-exposure count before a staff cancellation.
 * A participant payment that was approved or has a refund requested
 * represents money that needs reconciliation even if the player left.
 * No payment status is stored in session_participants.
 */
export const PAID_SESSION_EXPOSURE_STATES = ["approved", "refund_requested"] as const;

export function countDistinctPaidSessionUsers(
  payments: readonly { user_id: string | null; status: string | null }[],
): number {
  return new Set(
    payments
      .filter(
        (payment) =>
          (PAID_SESSION_EXPOSURE_STATES as readonly string[]).includes(payment.status ?? "") &&
          typeof payment.user_id === "string" &&
          payment.user_id.length > 0,
      )
      .map((payment) => payment.user_id as string),
  ).size;
}
